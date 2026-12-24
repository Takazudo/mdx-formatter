/**
 * Stdin-to-stdout formatting, shared by `mdx-formatter --stdin` and
 * `format-stdin.js`.
 */

import { decodeUtf8, formatContent } from './engine.js';
import { loadFullConfig } from './load-config.js';

export interface FormatStdinOptions {
  config?: string;
  onWarning?: (message: string) => void;
  onError: (message: string) => void;
}

/**
 * Only the formatted text goes to stdout. On any error the input bytes are
 * echoed unchanged, so `... > file` pipelines do not lose content, and the
 * exit code is 1.
 */
export async function formatStdin(options: FormatStdinOptions): Promise<void> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk as Buffer);
  }
  const input = Buffer.concat(chunks);

  let output: string | Buffer;
  try {
    const { settings, warnings } = loadFullConfig({ config: options.config });
    for (const warning of warnings) options.onWarning?.(warning);
    output = formatContent(decodeUtf8(input), settings);
  } catch (error) {
    options.onError(error instanceof Error ? error.message : String(error));
    output = input;
    // Not process.exit(): that can cut off a large pending pipe write.
    process.exitCode = 1;
  }
  process.stdout.write(output);
}
