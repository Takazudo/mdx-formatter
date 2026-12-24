#!/usr/bin/env node

import { readFileSync } from 'fs';
import { program } from 'commander';
import chalk from 'chalk';
import { fileNeedsFormatting, readUtf8File, reportContent, writeFormattedFile } from './engine.js';
import { loadFullConfig } from './load-config.js';
import { getNativeModule } from './rust-formatter.js';
import type { DryRunReportEntry } from './rust-formatter.js';
import { formatStdin } from './stdin.js';
import type { FormatterSettings } from './types.js';
import { discoverFiles, normalizeOperand } from './discover.js';

interface CliOptions {
  write?: boolean;
  check?: boolean;
  dryRun?: boolean;
  stdin?: boolean;
  config?: string;
  ignore: string;
  ignorePath: string[];
  gitignore: boolean;
}

const DEFAULT_PATTERNS = ['**/*.{md,mdx}'];

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf-8')) as {
  version: string;
};

function collectOption(value: string, previous: string[]): string[] {
  return [...previous, value];
}

program
  .name('mdx-formatter')
  .description('AST-based markdown and MDX formatter')
  .version(pkg.version)
  .argument('[patterns...]', 'Glob patterns or explicit files to format')
  .option('-w, --write', 'Write formatted files in place')
  .option('-c, --check', 'Check if files need formatting')
  .option(
    '--dry-run',
    [
      'Preview every change on stderr without touching files or stdout.',
      'Each entry is: `<path>:<start>-<end> [<rule>]`, followed by indented',
      '`- <before>` / `+ <after>` lines (≤3 each, truncated with `…`).',
      'Exits 0 whether or not there was anything to report.',
    ].join(' '),
  )
  .option(
    '--stdin',
    'Read stdin and write only the formatted text to stdout (echoes the input and exits 1 on error)',
  )
  .option('--config <path>', 'Path to config file (.mdx-formatter.json)')
  .option(
    '--ignore <patterns>',
    'Comma-separated patterns to ignore',
    'node_modules/**,dist/**,build/**,.git/**,worktrees/**',
  )
  .option(
    '--ignore-path <file>',
    'Read .gitignore-style rules from file (repeatable; later files override earlier ones)',
    collectOption,
    [],
  )
  .option('--no-gitignore', 'Disable automatic .gitignore discovery (enabled by default)')
  .action(async (patterns: string[], options: CliOptions) => {
    try {
      // commander does not natively encode "conflicts with" rules.
      const modes = [
        options.write && '--write',
        options.check && '--check',
        options.dryRun && '--dry-run',
        options.stdin && '--stdin',
        options.stdin && patterns.length > 0 && 'file operands',
      ].filter((mode) => typeof mode === 'string');
      if (modes.length > 1) {
        const last = modes.pop();
        throw new Error(`${modes.join(', ')} and ${last} cannot be combined`);
      }
      if (options.stdin) {
        await formatStdin({
          config: options.config,
          onWarning: printWarning,
          onError: printError,
        });
        return;
      }
      await main(patterns, options);
    } catch (error) {
      printError(error instanceof Error ? error.message : String(error));
      process.exit(1);
    }
  });

program.parse();

function printError(message: string): void {
  console.error(chalk.red('Error:'), message);
}

function printWarning(message: string): void {
  console.error(chalk.yellow('Warning:'), message);
}

/**
 * Main CLI function
 */
async function main(patterns: string[], options: CliOptions): Promise<void> {
  const cliIgnorePatterns = options.ignore.split(',').map((p) => p.trim());

  // Load config once: get both formatter settings and exclude patterns
  const { settings, excludePatterns, warnings } = loadFullConfig({ config: options.config });
  for (const warning of warnings) printWarning(warning);

  const operands = patterns.length === 0 ? DEFAULT_PATTERNS : patterns;
  const {
    files: uniqueFiles,
    anyMatchedBeforeFilter,
    badOperands,
  } = await discoverFiles(operands, {
    cliIgnorePatterns,
    excludePatterns,
    ignorePaths: options.ignorePath,
    useGitignore: options.gitignore,
  });

  if (badOperands.length > 0) {
    for (const { operand, reason } of badOperands) {
      if (reason === 'directory') {
        const globBase = operand.replace(/[\\/]+$/, '');
        console.error(
          `${operand}: is a directory (pass a glob such as '${globBase}/**/*.md' to format its contents)`,
        );
      } else {
        console.error(`${operand}: no such file`);
      }
    }
    process.exit(1);
  }

  if (uniqueFiles.length === 0) {
    const message = anyMatchedBeforeFilter
      ? 'All matching files were excluded by ignore/exclude patterns — 0 files to process.'
      : 'No files found matching the patterns.';
    if (options.dryRun) {
      console.error(chalk.yellow(message));
    } else {
      console.log(chalk.yellow(message));
    }
    return;
  }

  // Fail once here rather than once per file.
  getNativeModule();

  if (options.dryRun) {
    await runDryRun(uniqueFiles, settings);
    return;
  }

  console.log(chalk.blue(`Processing ${uniqueFiles.length} file(s)...`));

  let changedCount = 0;
  let errorCount = 0;

  for (const file of uniqueFiles) {
    const ioPath = normalizeOperand(file);
    try {
      if (options.write) {
        const changed = await writeFormattedFile(ioPath, settings);
        if (changed) {
          changedCount++;
          console.log(chalk.green('✓'), chalk.gray(file), chalk.green('formatted'));
        } else {
          console.log(chalk.gray('○'), chalk.gray(file), chalk.gray('unchanged'));
        }
      } else if (options.check) {
        const needsFormatting = await fileNeedsFormatting(ioPath, settings);
        if (needsFormatting) {
          changedCount++;
          console.log(chalk.yellow('⚠'), chalk.gray(file), chalk.yellow('needs formatting'));
        } else {
          console.log(chalk.green('✓'), chalk.gray(file), chalk.green('formatted correctly'));
        }
      } else {
        // Default: just show what would be done
        const needsFormatting = await fileNeedsFormatting(ioPath, settings);
        if (needsFormatting) {
          changedCount++;
          console.log(chalk.blue('→'), chalk.gray(file), chalk.blue('would be formatted'));
        } else {
          console.log(chalk.gray('○'), chalk.gray(file), chalk.gray('already formatted'));
        }
      }
    } catch (error) {
      errorCount++;
      const message = error instanceof Error ? error.message : String(error);
      console.error(chalk.red('✗'), chalk.gray(file), chalk.red(message));
    }
  }

  // Summary
  console.log();
  if (options.write) {
    if (changedCount > 0) {
      console.log(chalk.green(`✓ Formatted ${changedCount} file(s)`));
    } else if (errorCount === 0) {
      console.log(chalk.gray('All files are already formatted'));
    }
  } else if (options.check) {
    if (changedCount > 0) {
      console.log(chalk.yellow(`⚠ ${changedCount} file(s) need formatting`));
    } else if (errorCount === 0) {
      console.log(chalk.green('✓ All files are formatted correctly'));
    }
  } else {
    if (changedCount > 0) {
      console.log(chalk.blue(`→ ${changedCount} file(s) would be formatted`));
      console.log(chalk.gray('Use --write to apply changes'));
    } else if (errorCount === 0) {
      console.log(chalk.gray('All files are already formatted'));
    }
  }

  if (errorCount > 0) {
    console.log(chalk.red(`✗ ${errorCount} error(s) occurred`));
  }
  if (errorCount > 0 || (options.check && changedCount > 0)) {
    process.exit(1);
  }
}

/**
 * `--dry-run` handler. Mirrors the Rust CLI: writes every report entry +
 * summary to stderr, never touches stdout or disk, and always exits 0 — even
 * when an individual file fails to parse. The report format is identical to
 * the Rust CLI's so tooling can consume either.
 */
async function runDryRun(files: string[], settings: FormatterSettings): Promise<void> {
  let totalEntries = 0;
  let filesWithChanges = 0;

  for (const file of files) {
    const ioPath = normalizeOperand(file);
    let content: string;
    try {
      content = await readUtf8File(ioPath);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      process.stderr.write(`${file}: read error: ${message}\n`);
      continue;
    }

    let entries: DryRunReportEntry[];
    try {
      entries = reportContent(content, settings);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      process.stderr.write(`${file}: parse error: ${message}\n`);
      continue;
    }

    if (entries.length === 0) continue;

    filesWithChanges += 1;
    for (const entry of entries) {
      totalEntries += 1;
      writeReportEntry(file, entry);
    }
  }

  const entryWord = totalEntries === 1 ? 'entry' : 'entries';
  const fileWord = filesWithChanges === 1 ? 'file' : 'files';
  process.stderr.write(
    `\n${totalEntries} ${entryWord} across ${filesWithChanges} ${fileWord} ` +
      `(dry-run; no files were modified).\n`,
  );
}

/** Render one report entry to stderr in the format shared with the Rust CLI. */
function writeReportEntry(path: string, entry: DryRunReportEntry): void {
  const start1 = entry.startLine + 1;
  const end1 = entry.endLine + 1;
  process.stderr.write(`${path}:${start1}-${end1} [${entry.rule}]\n`);
  writeSnippet(entry.before, '-');
  writeSnippet(entry.after, '+');
}

/**
 * Write up to 3 lines of a before/after snippet, truncating the rest with
 * `…`. Empty snippets render as `(no lines)` so a delete-only change is
 * still visible to the user.
 */
function writeSnippet(snippet: string[], prefix: '-' | '+'): void {
  if (snippet.length === 0) {
    process.stderr.write(`  ${prefix} (no lines)\n`);
    return;
  }
  const MAX = 3;
  for (const line of snippet.slice(0, MAX)) {
    process.stderr.write(`  ${prefix} ${line}\n`);
  }
  if (snippet.length > MAX) {
    process.stderr.write(`  ${prefix} …\n`);
  }
}
