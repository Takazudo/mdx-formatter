import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkFile, format, formatFile } from '../src/index.js';
import { nativeDryRunReport, nativeFormat } from '../src/rust-formatter.js';
import { cliEntry, repoRoot, runCli, tsxEntry } from './test-helpers.js';

const TIMEOUT = 30_000;
// "# 日本語" in Shift_JIS, which is not valid UTF-8.
const SHIFT_JIS = Buffer.from([0x23, 0x20, 0x93, 0xfa, 0x96, 0x7b, 0x8c, 0xea, 0x0a, 0x78, 0x0a]);
const UNFORMATTED = '# Title\nBody\n';
const FORMATTED = '# Title\n\nBody\n';
const LOOSE_LIST = '- a\n\n- b\n';

async function tempDir(files: Record<string, string | Buffer> = {}): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mdx-cli-errors-'));
  for (const [name, content] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(dir, name)), { recursive: true });
    await fs.writeFile(path.join(dir, name), content);
  }
  return dir;
}

function pipe(
  args: string[],
  input: string | Buffer,
  cwd: string,
  entry = cliEntry,
): Promise<{ stdout: Buffer; stderr: string; code: number | null }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [tsxEntry, entry, ...args], { cwd });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));
    child.stdin.on('error', () => {}); // The child may exit without reading stdin.
    child.on('error', reject);
    child.on('close', (code) =>
      resolve({ stdout: Buffer.concat(stdout), stderr: Buffer.concat(stderr).toString(), code }),
    );
    child.stdin.end(input);
  });
}

/** An installed-package layout, with src/ standing in for dist/. */
async function installPackage({ native }: { native: boolean }): Promise<string> {
  const dir = await tempDir();
  await fs.cp(path.join(repoRoot, 'src'), path.join(dir, 'dist'), { recursive: true });
  for (const file of ['package.json', 'format-stdin.js']) {
    await fs.copyFile(path.join(repoRoot, file), path.join(dir, file));
  }
  await fs.mkdir(path.join(dir, 'node_modules'));
  for (const dependency of ['chalk', 'commander', 'glob', 'ignore']) {
    await fs.symlink(
      await fs.realpath(path.join(repoRoot, 'node_modules', dependency)),
      path.join(dir, 'node_modules', dependency),
      'dir',
    );
  }
  if (native) await fs.symlink(path.join(repoRoot, 'crates'), path.join(dir, 'crates'), 'dir');
  return dir;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('files that are not valid UTF-8', () => {
  it(
    '--write leaves the bytes alone, formats the other files and exits 1',
    async () => {
      const cwd = await tempDir({ 'a-sjis.md': SHIFT_JIS, 'b.md': UNFORMATTED });

      const result = await runCli(['--write'], { cwd });

      expect(result.code).toBe(1);
      expect(result.stderr).toContain('a-sjis.md');
      expect(result.stderr).toContain('not valid UTF-8');
      expect(await fs.readFile(path.join(cwd, 'a-sjis.md'))).toEqual(SHIFT_JIS);
      expect(await fs.readFile(path.join(cwd, 'b.md'), 'utf-8')).toBe(FORMATTED);
    },
    TIMEOUT,
  );

  it(
    '--write does not claim that everything is formatted when a file errored',
    async () => {
      const cwd = await tempDir({ 'sjis.md': SHIFT_JIS });

      const result = await runCli(['--write'], { cwd });

      expect(result.code).toBe(1);
      expect(result.stdout).not.toContain('All files are already formatted');
      expect(result.stdout).toContain('1 error(s) occurred');
    },
    TIMEOUT,
  );

  it(
    '--check counts errored files next to files that need formatting',
    async () => {
      const cwd = await tempDir({ 'a-sjis.md': SHIFT_JIS, 'b.md': UNFORMATTED });

      const result = await runCli(['--check'], { cwd });

      expect(result.code).toBe(1);
      expect(result.stdout).toContain('1 file(s) need formatting');
      expect(result.stdout).toContain('1 error(s) occurred');
    },
    TIMEOUT,
  );

  it(
    '--dry-run reports the file and still exits 0',
    async () => {
      const cwd = await tempDir({ 'sjis.md': SHIFT_JIS });

      const result = await runCli(['--dry-run'], { cwd });

      expect(result.code).toBe(0);
      expect(result.stdout).toBe('');
      expect(result.stderr).toContain('sjis.md: read error: not valid UTF-8');
    },
    TIMEOUT,
  );

  it('formatFile and checkFile reject without touching the file', async () => {
    const file = path.join(await tempDir({ 'sjis.md': SHIFT_JIS }), 'sjis.md');

    await expect(formatFile(file)).rejects.toThrow('not valid UTF-8');
    await expect(checkFile(file)).rejects.toThrow('not valid UTF-8');
    expect(await fs.readFile(file)).toEqual(SHIFT_JIS);
  });

  it('formatFile keeps a UTF-8 byte order mark', async () => {
    const file = path.join(await tempDir({ 'bom.md': `\uFEFF${UNFORMATTED}` }), 'bom.md');

    await formatFile(file);

    expect((await fs.readFile(file)).subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
  });
});

describe('config problems', () => {
  it.each([
    ['a missing --config file', {}, ['--config', 'nope.json'], 'nope.json'],
    ['a directory as --config', { 'conf/x': '' }, ['--config', 'conf'], "'conf'"],
    ['an empty --config value', {}, ['--config', ''], 'Cannot read config file'],
    ['broken JSON', { '.mdx-formatter.json': '{ nope' }, [], 'Invalid JSON in config file'],
    ['a non-object config', { '.mdx-formatter.json': '[]' }, [], 'expected a JSON object'],
    [
      'a non-object package.json key',
      { 'package.json': '{"mdx-formatter": "x"}' },
      [],
      'package.json',
    ],
    [
      'a wrong-type option',
      { '.mdx-formatter.json': '{"formatMultiLineJsx": false}' },
      [],
      '"formatMultiLineJsx": expected an object, found false; write { "enabled": false }',
    ],
    [
      'a broken package.json that configures us',
      { 'package.json': '{"mdx-formatter": {},}' },
      [],
      'package.json',
    ],
  ] as Array<[string, Record<string, string>, string[], string]>)(
    '%s exits 1 before touching files',
    async (_name, files, args, expected) => {
      const cwd = await tempDir({ ...files, 'a.md': UNFORMATTED });

      const result = await runCli(['--write', ...args], { cwd });

      expect(result.code).toBe(1);
      expect(result.stderr).toContain(expected);
      expect(await fs.readFile(path.join(cwd, 'a.md'), 'utf-8')).toBe(UNFORMATTED);
    },
    TIMEOUT,
  );

  // In-process, because tsx itself refuses to start next to a broken package.json.
  it('a broken package.json without our key is not our error', async () => {
    const cwd = await tempDir({ 'package.json': '{ nope' });
    vi.spyOn(process, 'cwd').mockReturnValue(cwd);

    await expect(format(UNFORMATTED)).resolves.toBe(FORMATTED);
  });

  it(
    'an unknown key warns once on stderr and does not change the exit code',
    async () => {
      const cwd = await tempDir({
        '.mdx-formatter.json': '{"nope": true}',
        'a.md': FORMATTED,
        'b.md': FORMATTED,
      });

      const result = await runCli(['--check'], { cwd });

      expect(result.code).toBe(0);
      expect(result.stderr.match(/unknown option "nope"/g)).toHaveLength(1);
    },
    TIMEOUT,
  );

  it(
    'a removed option warns once and changes neither the output nor the exit code',
    async () => {
      const cwd = await tempDir({
        '.mdx-formatter.json': '{"preserveAdmonitions": {"enabled": false}}',
        'a.md': UNFORMATTED,
        'b.md': FORMATTED,
      });

      const result = await runCli(['--write'], { cwd });

      expect(result.code).toBe(0);
      expect(result.stderr.match(/"preserveAdmonitions" was removed in 2\.0\.0/g)).toHaveLength(1);
      expect(await fs.readFile(path.join(cwd, 'a.md'), 'utf-8')).toBe(FORMATTED);
    },
    TIMEOUT,
  );

  it.each([false, true])(
    'wrong-type settings reject with throwOnError: %s',
    async (throwOnError) => {
      const settings = { errorHandling: { throwOnError }, formatMultiLineJsx: false } as never;
      const expected = '"formatMultiLineJsx": expected an object, found false';

      await expect(format(UNFORMATTED, { settings })).rejects.toThrow(expected);
      expect(() => nativeFormat(UNFORMATTED, JSON.stringify(settings))).toThrow(expected);
      expect(() => nativeDryRunReport(UNFORMATTED, JSON.stringify(settings))).toThrow(expected);
    },
  );

  it(
    '--config ignores list-normalize keys of the default config file',
    async () => {
      const cwd = await tempDir({
        '.mdx-formatter.json': '{"tighten-list-item-spacing": "off"}',
        'other.json': '{}',
        'list.md': LOOSE_LIST,
      });

      const byDefault = await runCli(['--check'], { cwd });
      const withOther = await runCli(['--check', '--config', 'other.json'], { cwd });

      expect(byDefault.code).toBe(0);
      expect(withOther.code).toBe(1);
    },
    TIMEOUT,
  );

  it('format() with settings still merges the project config', async () => {
    const settings = { formatMultiLineJsx: { indentSize: 4 } };
    expect(await format(LOOSE_LIST, { settings })).toBe('- a\n- b\n');

    const cwd = await tempDir({ '.mdx-formatter.json': '{"tighten-list-item-spacing": "off"}' });
    vi.spyOn(process, 'cwd').mockReturnValue(cwd);

    expect(await format(LOOSE_LIST, { settings })).toBe(LOOSE_LIST);
  });
});

describe('option conflicts', () => {
  it.each([
    [['--write', '--check'], '--write and --check cannot be combined'],
    [['--write', '--check', '--dry-run'], '--write, --check and --dry-run cannot be combined'],
    [['--stdin', '--write'], '--write and --stdin cannot be combined'],
    [['--stdin', '--check'], '--check and --stdin cannot be combined'],
    [['--stdin', '--dry-run'], '--dry-run and --stdin cannot be combined'],
    [['--stdin', 'a.md'], '--stdin and file operands cannot be combined'],
  ])(
    '%j names the flags given',
    async (args, message) => {
      const result = await runCli(args);

      expect(result.code).toBe(1);
      expect(result.stdout).toBe('');
      expect(result.stderr).toContain(message);
    },
    TIMEOUT,
  );
});

describe('--stdin', () => {
  it(
    'writes only the formatted text to stdout and honours the config',
    async () => {
      const cwd = await tempDir({
        '.mdx-formatter.json': '{"tighten-list-item-spacing": "off"}',
        'other.json': '{"nope": 1}',
      });

      const plain = await pipe(['--stdin'], UNFORMATTED, cwd);
      const configured = await pipe(['--stdin'], LOOSE_LIST, cwd);
      const other = await pipe(['--stdin', '--config', 'other.json'], LOOSE_LIST, cwd);

      expect(plain).toEqual({ stdout: Buffer.from(FORMATTED), stderr: '', code: 0 });
      expect(configured.stdout.toString()).toBe(LOOSE_LIST);
      expect(other.stdout.toString()).toBe('- a\n- b\n');
      expect(other.stderr).toContain('unknown option "nope"');
      expect(other.code).toBe(0);
    },
    TIMEOUT,
  );

  it(
    'echoes the exact input bytes and exits 1 on error',
    async () => {
      const cwd = await tempDir();
      // Larger than a pipe buffer, so an early exit would truncate it.
      const large = Buffer.concat(Array.from({ length: 50_000 }, () => SHIFT_JIS));

      const invalid = await pipe(['--stdin'], large, cwd);
      const badConfig = await pipe(['--stdin', '--config', 'nope.json'], UNFORMATTED, cwd);

      expect(invalid.code).toBe(1);
      expect(invalid.stdout.equals(large)).toBe(true);
      expect(invalid.stderr).toContain('not valid UTF-8');
      expect(badConfig.code).toBe(1);
      expect(badConfig.stdout.toString()).toBe(UNFORMATTED);
      expect(badConfig.stderr).toContain('nope.json');
    },
    TIMEOUT,
  );

  it(
    'format-stdin.js formats, and echoes the original bytes on error',
    async () => {
      const cwd = await installPackage({ native: true });
      const script = path.join(cwd, 'format-stdin.js');

      const ok = await pipe([], UNFORMATTED, cwd, script);
      const invalid = await pipe([], SHIFT_JIS, cwd, script);

      expect(ok).toEqual({ stdout: Buffer.from(FORMATTED), stderr: '', code: 0 });
      expect(invalid.code).toBe(1);
      expect(invalid.stdout).toEqual(SHIFT_JIS);
      expect(invalid.stderr).toContain('Format error: not valid UTF-8');
    },
    TIMEOUT,
  );
});

describe('without the native module', () => {
  it(
    '--version and --help work, and formatting explains what is missing',
    async () => {
      const cwd = await installPackage({ native: false });
      const entry = path.join(cwd, 'dist/cli.ts');
      const file = path.join(cwd, 'a.md');
      await fs.writeFile(file, UNFORMATTED);

      const version = await pipe(['--version'], '', cwd, entry);
      const help = await pipe(['--help'], '', cwd, entry);
      const write = await pipe(['--write', 'a.md'], '', cwd, entry);

      expect(version.code).toBe(0);
      expect(help.code).toBe(0);
      expect(help.stdout.toString()).toContain('--stdin');
      expect(write.code).toBe(1);
      expect(write.stderr).toContain(`${process.platform}-${process.arch}`);
      expect(write.stderr).toContain('Supported platforms:');
      expect(write.stderr).not.toMatch(/^\s+at /m);
      expect(await fs.readFile(file, 'utf-8')).toBe(UNFORMATTED);
    },
    TIMEOUT,
  );
});

describe('processing order', () => {
  it(
    'is sorted by path, whatever order the operands have',
    async () => {
      const files = ['b.md', 'a/z.md', 'c.md', 'a.md'];
      const cwd = await tempDir(Object.fromEntries(files.map((file) => [file, FORMATTED])));

      const globbed = await runCli(['--check'], { cwd });
      const listed = await runCli(['--check', 'c.md', 'b.md', '*/*.md', 'a.md'], { cwd });

      const order = (stdout: string) => stdout.match(/\S+\.md/g);
      expect(order(globbed.stdout)).toEqual(['a.md', 'a/z.md', 'b.md', 'c.md']);
      expect(order(listed.stdout)).toEqual(order(globbed.stdout));
    },
    TIMEOUT,
  );
});
