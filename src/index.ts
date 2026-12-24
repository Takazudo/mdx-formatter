/**
 * Main entry point for mdx-formatter.
 * Uses the Rust napi formatter as the sole formatting engine.
 */

import { loadConfig } from './load-config.js';
import { detectMdx } from './detect-mdx.js';
import { fileNeedsFormatting, formatContent, reportContent, writeFormattedFile } from './engine.js';
import type { DryRunReportEntry } from './rust-formatter.js';
import { formatterSettings } from './settings.js';
import type { FormatOptions } from './types.js';

export { detectMdx };
export type { DryRunReportEntry };

/**
 * Format markdown/MDX content using the Rust formatter.
 */
export async function format(content: string, options: FormatOptions = {}): Promise<string> {
  return formatContent(content, loadConfig(options));
}

/**
 * Synchronous format with default settings.
 * API-compatible with @takazudo/mdx-formatter-wasm's format_with_defaults().
 * Useful for mocking the WASM module in Node.js test environments.
 */
export function formatSync(content: string): string {
  return formatContent(content, formatterSettings);
}

/**
 * Format a file and write it back if changed.
 * Rejects, leaving the file untouched, when it is not valid UTF-8.
 */
export async function formatFile(filePath: string, options: FormatOptions = {}): Promise<boolean> {
  return writeFormattedFile(filePath, loadConfig(options));
}

/**
 * Check if a file needs formatting. Rejects when it is not valid UTF-8.
 */
export async function checkFile(filePath: string, options: FormatOptions = {}): Promise<boolean> {
  return fileNeedsFormatting(filePath, loadConfig(options));
}

/**
 * Compute the dry-run report for `content` without modifying it.
 *
 * Entries describe every change the formatter's rules would make, with
 * 0-indexed line ranges and `before`/`after` snippets. Used by the CLI
 * `--dry-run` flag and exposed here so library consumers can audit a corpus
 * programmatically.
 */
export function dryRunReport(content: string, options: FormatOptions = {}): DryRunReportEntry[] {
  return reportContent(content, loadConfig(options));
}

export default {
  format,
  formatSync,
  formatFile,
  checkFile,
  dryRunReport,
  detectMdx,
};
