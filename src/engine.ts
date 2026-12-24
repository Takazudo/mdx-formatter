/**
 * Formatting with already-resolved settings. `index.ts` (the public API) loads
 * the config first; the CLI loads it once per run and calls these directly.
 */

import { promises as fs } from 'fs';
import { nativeDryRunReport, nativeFormat } from './rust-formatter.js';
import type { DryRunReportEntry } from './rust-formatter.js';
import type { FormatterSettings } from './types.js';

/** Decode strictly: a lossy decode would write U+FFFD over the user's bytes. */
export function decodeUtf8(bytes: Uint8Array): string {
  try {
    // ignoreBOM: true keeps a leading BOM in the string, so it survives a rewrite.
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch (cause) {
    throw new Error('not valid UTF-8', { cause });
  }
}

export async function readUtf8File(filePath: string): Promise<string> {
  return decodeUtf8(await fs.readFile(filePath));
}

export function formatContent(content: string, settings: FormatterSettings): string {
  return nativeFormat(content, JSON.stringify(settings));
}

export function reportContent(content: string, settings: FormatterSettings): DryRunReportEntry[] {
  return nativeDryRunReport(content, JSON.stringify(settings));
}

export async function writeFormattedFile(
  filePath: string,
  settings: FormatterSettings,
): Promise<boolean> {
  const content = await readUtf8File(filePath);
  const formatted = formatContent(content, settings);
  if (content === formatted) return false;

  await fs.writeFile(filePath, formatted, 'utf-8');
  return true;
}

export async function fileNeedsFormatting(
  filePath: string,
  settings: FormatterSettings,
): Promise<boolean> {
  const content = await readUtf8File(filePath);
  return content !== formatContent(content, settings);
}
