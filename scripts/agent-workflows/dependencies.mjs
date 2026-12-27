import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { inventory, plan } from './resolve-bumps.mjs';

export function audit({ status, stdout, error }) {
  if (error || ![0, 1].includes(status)) throw Error('Registry unavailable');
  const data = JSON.parse(stdout);
  const counts = data?.metadata?.vulnerabilities;
  const levels = ['info', 'low', 'moderate', 'high', 'critical'];
  const count = levels.reduce((n, k) => n + counts?.[k], 0);
  if (
    !counts ||
    data.error ||
    data.code ||
    Object.keys(counts).some((k) => ![...levels, 'total'].includes(k)) ||
    levels.some((k) => !Number.isSafeInteger(counts[k]) || counts[k] < 0) ||
    !Number.isSafeInteger(count) ||
    ('total' in counts && counts.total !== count) ||
    (!count && status !== 0)
  )
    throw Error('Inconclusive audit');
  return { count, data };
}
function native({ dir, manager }) {
  if (!['npm', 'pnpm'].includes(manager)) throw Error('Confirm native audit for ' + manager);
  return spawnSync(manager, ['audit', '--json'], {
    cwd: dir,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
}
export async function composite({
  root = '.',
  report = native,
  resolve = plan,
  dryRun = true,
  applyReviewed,
} = {}) {
  const inv = inventory(root);
  const capture = () => inv.roots.map((r) => ({ root: r.dir, ...audit(report(r)) }));
  const before = capture();
  const firstParty = await resolve(inv);
  const result = { before, firstParty };
  if (dryRun) return result;
  if (firstParty.rows.some((r) => r.hold)) throw Error('Unresolved hold');
  for (const r of inv.roots) await applyReviewed(r, result);
  return { ...result, after: capture() };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(await composite()));
