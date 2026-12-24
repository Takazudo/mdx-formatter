#!/usr/bin/env node

/**
 * Simple stdin formatter wrapper for use in pipelines
 * Usage: cat file.md | ./format-stdin.js > formatted.md
 *
 * Same as `mdx-formatter --stdin`, kept for existing callers.
 */

import { formatStdin } from './dist/stdin.js';

await formatStdin({
  onWarning: (message) => process.stderr.write(`Warning: ${message}\n`),
  onError: (message) => process.stderr.write(`Format error: ${message}\n`),
});
