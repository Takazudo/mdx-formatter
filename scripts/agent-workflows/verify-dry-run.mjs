import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

export function verify({ workflow_runs: runs }, { VERSION, SHA, GITHUB_SHA }) {
  assert.match(SHA, /^[a-f0-9]{40}$/);
  assert.match(GITHUB_SHA, /^[a-f0-9]{40}$/);
  assert.match(VERSION, /^\d+\.\d+\.\d+$/);
  const title = 'Release coordinator v' + VERSION + ' @ ' + SHA + ' (dry run)';
  const latest = runs.find(
    (r) =>
      r.path === '.github/workflows/release-coordinator.yml' &&
      r.event === 'workflow_dispatch' &&
      r.head_branch === 'main' &&
      r.head_sha === GITHUB_SHA &&
      r.display_title === title,
  );
  assert(
    latest?.status === 'completed' && latest.conclusion === 'success',
    'Run a successful matching coordinator dry run first',
  );
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  verify(JSON.parse(readFileSync(0, 'utf8')), process.env);
