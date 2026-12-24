/**
 * Configuration loading for mdx-formatter
 *
 * Loads and merges settings from three layers:
 * 1. Built-in defaults (from settings.ts)
 * 2. Config file (.mdx-formatter.json or "mdx-formatter" key in package.json)
 * 3. Programmatic options (passed to format())
 */

import { readFileSync } from 'fs';
import { resolve } from 'path';
import { formatterSettings } from './settings.js';
import { deepCloneSettings, deepMerge } from './utils.js';
import type { FormatterSettings, FormatOptions } from './types.js';

/**
 * Type-safe wrapper for merging settings with untyped config objects.
 * The deep merge operates on plain objects, so we cast at the boundary.
 */
function mergeSettings(
  base: FormatterSettings,
  overrides: Record<string, unknown>,
): FormatterSettings {
  return deepMerge(
    base as unknown as Record<string, unknown>,
    overrides,
  ) as unknown as FormatterSettings;
}

/** Mirrors the mode enums in crates/mdx-formatter-core/src/types.rs. */
const LIST_NORMALIZE_VALUES: Record<string, string[]> = {
  'tighten-list-continuations': ['off', 'heuristic', 'aggressive'],
  'tighten-list-item-spacing': ['off', 'heuristic', 'aggressive'],
  'recover-escaped-code-in-lists': ['off', 'safe', 'aggressive'],
  'recover-escaped-tables-in-lists': ['off', 'safe', 'aggressive'],
  'recover-escaped-paragraphs-in-lists': ['off', 'heuristic', 'aggressive'],
};

/** Options that never had an effect and were removed in 2.0.0. */
const REMOVED_OPTIONS = [
  'autoDetectIndent',
  'preserveAdmonitions',
  'formatMultiLineJsx.indentType',
  'indentJsxContent.indentType',
  'formatHtmlBlocksInMdx.formatterConfig.parser',
  'formatHtmlBlocksInMdx.formatterConfig.useTabs',
  'formatYamlFrontmatter.lineWidth',
  'formatYamlFrontmatter.noCompatMode',
];

interface FileConfig {
  source: string;
  config: Record<string, unknown>;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function readConfigText(path: string): string {
  try {
    return readFileSync(resolve(path), 'utf-8');
  } catch (cause) {
    throw new Error(`Cannot read config file '${path}': ${errorMessage(cause)}`, { cause });
  }
}

/** Like `readConfigText`, but a file that does not exist is `null`. */
function readOptionalConfigText(path: string): string | null {
  try {
    return readConfigText(path);
  } catch (error) {
    const { code } = (error as Error).cause as NodeJS.ErrnoException;
    if (code === 'ENOENT') return null;
    throw error;
  }
}

function parseConfigJson(path: string, text: string): unknown {
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (cause) {
    throw new Error(`Invalid JSON in config file '${path}': ${errorMessage(cause)}`, { cause });
  }
}

function requireObject(source: string, value: unknown): FileConfig {
  if (!isPlainObject(value)) {
    throw new Error(`Invalid config in ${source}: expected a JSON object`);
  }
  return { source, config: value };
}

/**
 * Find and read the config file. Returns `null` when no default config exists;
 * throws when an explicit path cannot be read or any found config is invalid.
 */
function findConfigFile(configPath?: string): FileConfig | null {
  if (configPath !== undefined) {
    const text = readConfigText(configPath);
    return requireObject(`'${configPath}'`, parseConfigJson(configPath, text));
  }

  const defaultPath = '.mdx-formatter.json';
  const defaultText = readOptionalConfigText(defaultPath);
  if (defaultText !== null) {
    return requireObject(`'${defaultPath}'`, parseConfigJson(defaultPath, defaultText));
  }

  // A package.json that never mentions our key is not a config file, so its
  // problems are not ours to report.
  const packageText = readOptionalConfigText('package.json');
  if (packageText === null || !packageText.includes('"mdx-formatter"')) return null;
  const pkg = parseConfigJson('package.json', packageText);
  if (!isPlainObject(pkg) || !Object.hasOwn(pkg, 'mdx-formatter')) return null;
  return requireObject(`'package.json' ("mdx-formatter" key)`, pkg['mdx-formatter']);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

/**
 * Describe the first option in `value` whose type differs from its default at
 * the same path. Keep the wording in step with `check_option_types` in
 * crates/mdx-formatter-core/src/types.rs.
 */
function findTypeError(value: unknown, defaultValue: unknown, path = ''): string | undefined {
  let expected: string;
  if (isPlainObject(defaultValue)) {
    if (isPlainObject(value)) {
      for (const [key, child] of Object.entries(value)) {
        // `undefined` can only come from the JS API, where it means "not set".
        if (child === undefined || !Object.hasOwn(defaultValue, key)) continue;
        const error = findTypeError(child, defaultValue[key], path ? `${path}.${key}` : key);
        if (error !== undefined) return error;
      }
      return undefined;
    }
    expected = 'an object';
  } else if (Array.isArray(defaultValue)) {
    if (isStringArray(value)) return undefined;
    expected = 'an array of strings';
  } else if (typeof defaultValue === 'number') {
    if (Number.isSafeInteger(value) && (value as number) >= 0) return undefined;
    expected = 'a non-negative integer';
  } else {
    if (typeof value === typeof defaultValue) return undefined;
    expected = `a ${typeof defaultValue}`;
  }

  const found = JSON.stringify(value) ?? String(value);
  if (path === '') return `expected ${expected}, found ${found}`;
  const hint =
    typeof value === 'boolean' && isPlainObject(defaultValue) && 'enabled' in defaultValue
      ? `; write { "enabled": ${value} }`
      : '';
  return `invalid value for "${path}": expected ${expected}, found ${found}${hint}`;
}

/** Throw when a known option has a value of the wrong type. */
function checkOptionTypes(source: string, options: unknown, defaults: object): void {
  const error = findTypeError(options, defaults);
  if (error !== undefined) throw new Error(`Invalid config in ${source}: ${error}`);
}

/** One message per unknown or removed key, or invalid list-normalize value. */
function collectConfigWarnings({ source, config }: FileConfig): string[] {
  const warnings: string[] = [];

  const checkKeys = (
    value: Record<string, unknown>,
    known: Record<string, unknown>,
    prefix: string,
  ): void => {
    for (const [key, child] of Object.entries(value)) {
      const path = `${prefix}${key}`;
      if (prefix === '') {
        if (key === 'exclude' || key === '$schema') continue;
        if (Object.hasOwn(LIST_NORMALIZE_VALUES, key)) {
          const allowed = LIST_NORMALIZE_VALUES[key]!;
          if (typeof child !== 'string' || !allowed.includes(child)) {
            warnings.push(
              `${source}: invalid value ${JSON.stringify(child)} for "${key}" ` +
                `(expected ${allowed.map((item) => `"${item}"`).join(', ')}); using the default`,
            );
          }
          continue;
        }
      }
      if (REMOVED_OPTIONS.includes(path)) {
        warnings.push(`${source}: option "${path}" was removed in 2.0.0; it had no effect`);
        continue;
      }
      if (!Object.hasOwn(known, key)) {
        warnings.push(`${source}: unknown option "${path}" is ignored`);
        continue;
      }
      const knownChild = known[key];
      if (isPlainObject(child) && isPlainObject(knownChild)) {
        checkKeys(child, knownChild, `${path}.`);
      }
    }
  };

  checkKeys(config, formatterSettings as unknown as Record<string, unknown>, '');
  return warnings;
}

/**
 * Load config file once and return both formatter settings and exclude patterns.
 * This avoids reading the config file multiple times in the CLI path.
 * `warnings` describes ignored parts of the config file; the caller prints them.
 */
export function loadFullConfig(options: FormatOptions = {}): {
  settings: FormatterSettings;
  excludePatterns: string[];
  warnings: string[];
} {
  // Layer 1: Built-in defaults
  let settings = deepCloneSettings(formatterSettings);

  // Layer 2: Config file
  const fileConfig = findConfigFile(options.config);

  // Extract exclude patterns (CLI concern, not formatter settings)
  let excludePatterns: string[] = [];
  let warnings: string[] = [];
  if (fileConfig) {
    const { config } = fileConfig;
    checkOptionTypes(fileConfig.source, config, { ...formatterSettings, exclude: [] });
    warnings = collectConfigWarnings(fileConfig);
    if (config.exclude !== undefined) excludePatterns = config.exclude as string[];
    const formatterConfig = { ...config };
    delete formatterConfig.exclude;
    settings = mergeSettings(settings, formatterConfig);
  }

  // Layer 3: Programmatic options
  if (options.settings) {
    checkOptionTypes('the "settings" argument', options.settings, formatterSettings);
    settings = mergeSettings(settings, options.settings as Record<string, unknown>);
  }

  return { settings, excludePatterns, warnings };
}

/**
 * Load exclude patterns from config file.
 * These are glob patterns for files the CLI should skip.
 */
export function loadExcludePatterns(configPath?: string): string[] {
  return loadFullConfig({ config: configPath }).excludePatterns;
}

/**
 * Load and merge all configuration layers
 */
export function loadConfig(options: FormatOptions = {}): FormatterSettings {
  return loadFullConfig(options).settings;
}
