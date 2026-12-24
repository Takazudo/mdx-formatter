/**
 * Rust napi formatter loader.
 * Loads the native Rust formatter compiled via napi-rs.
 * This is the sole formatting engine — no TypeScript fallback.
 */

import { createRequire } from 'module';
import { platform, arch } from 'os';

const require = createRequire(import.meta.url);

type NativeFormat = (content: string, settingsJson: string) => string;
type NativeDryRunReport = (content: string, settingsJson: string) => string;

/**
 * One dry-run report entry, as produced by the Rust `ReportSink` and
 * serialized through the napi `dry_run_report` / `dryRunReport` export.
 * Line numbers are 0-indexed; the TS CLI converts them to 1-based when
 * printing.
 */
export interface DryRunReportEntry {
  rule: string;
  startLine: number;
  endLine: number;
  before: string[];
  after: string[];
}

const PLATFORM_PACKAGES: Record<string, string> = {
  'darwin-arm64': '@takazudo/mdx-formatter-darwin-arm64',
  'darwin-x64': '@takazudo/mdx-formatter-darwin-x64',
  'linux-x64': '@takazudo/mdx-formatter-linux-x64-gnu',
  'win32-x64': '@takazudo/mdx-formatter-win32-x64-msvc',
};

interface NativeModule {
  format: NativeFormat;
  dryRunReport?: NativeDryRunReport;
}

/** Parameters exist so tests can simulate other platforms and broken installs. */
export function loadNativeModule(
  load: (id: string) => unknown = require,
  target = `${platform()}-${arch()}`,
): NativeModule {
  // In the repo, prefer a freshly built local native module so tests exercise
  // the code from the current checkout instead of the last published binary.
  let localError: unknown;
  try {
    return load('../crates/mdx-formatter-napi/mdx-formatter-napi.node') as NativeModule;
  } catch (error) {
    localError = error;
  }

  const supported = `Supported platforms: ${Object.keys(PLATFORM_PACKAGES).join(', ')}.`;
  const packageName = Object.hasOwn(PLATFORM_PACKAGES, target)
    ? PLATFORM_PACKAGES[target]
    : undefined;
  if (packageName === undefined) {
    throw new Error(`mdx-formatter has no native module for ${target}. ${supported}`, {
      cause: localError,
    });
  }

  try {
    return load(packageName) as NativeModule;
  } catch (cause) {
    const reason = (cause instanceof Error ? cause.message : String(cause)).split('\n')[0];
    throw new Error(
      [
        `Cannot load the mdx-formatter native module for ${target}: ${reason}`,
        `It comes from the optional dependency ${packageName}; reinstall without omitting optional dependencies.`,
        `${supported} In a source checkout, run: pnpm build:rust`,
      ].join('\n'),
      { cause },
    );
  }
}

let nativeModule: NativeModule | undefined;

/**
 * Load the native module on first use, not at import, so `--version` and
 * `--help` work without it. Throws if it is not available.
 */
export function getNativeModule(): NativeModule {
  nativeModule ??= loadNativeModule();
  return nativeModule;
}

export function nativeFormat(content: string, settingsJson: string): string {
  return getNativeModule().format(content, settingsJson);
}

/**
 * Compute the dry-run report for `content`. Returns a parsed array of
 * `DryRunReportEntry`. Throws if the binary is older than this TS build and
 * does not yet export `dryRunReport` (see `build:rust`).
 */
export function nativeDryRunReport(content: string, settingsJson: string): DryRunReportEntry[] {
  const native = getNativeModule();
  if (typeof native.dryRunReport !== 'function') {
    throw new Error(
      'The loaded Rust native module does not export `dryRunReport`. ' +
        'Rebuild it with: pnpm build:rust',
    );
  }
  const json = native.dryRunReport(content, settingsJson);
  return JSON.parse(json) as DryRunReportEntry[];
}

/**
 * Check if the Rust formatter is available
 */
export function isRustFormatterAvailable(): boolean {
  try {
    getNativeModule();
    return true;
  } catch {
    return false;
  }
}
