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

/** Valid rule keys that have no default, so `formatterSettings` lacks them. */
const KEYS_WITHOUT_DEFAULT = ['formatMultiLineJsx.indentType', 'indentJsxContent.indentType'];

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

/** One message per unknown key or invalid list-normalize value. */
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
      if (!Object.hasOwn(known, key)) {
        if (!KEYS_WITHOUT_DEFAULT.includes(path)) {
          warnings.push(`${source}: unknown option "${path}" is ignored`);
        }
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
    warnings = collectConfigWarnings(fileConfig);
    if (Array.isArray(config.exclude)) {
      excludePatterns = config.exclude.filter((item): item is string => typeof item === 'string');
    }
    const formatterConfig = { ...config };
    delete formatterConfig.exclude;
    settings = mergeSettings(settings, formatterConfig);
  }

  // Layer 3: Programmatic options
  if (options.settings) {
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
