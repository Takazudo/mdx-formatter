import assert from 'node:assert/strict';
import { publishOrder } from '../release/package-list.mjs';

export const gates = ['test (22.12)', 'test (24)', 'test (26)', 'Build Documentation Site'];
const sha = (v) => assert.match(v, /^[a-f0-9]{40}$/);
function exact(entries, names) {
  assert.equal(entries.length, names.length);
  assert.deepEqual(entries.map((e) => e.name).sort(), [...names].sort());
}

// A read-only decision aid. Never dispatches or publishes.
export function remaining(round, evidence) {
  if (round.base === 'develop') return [];
  assert.equal(round.base, 'main');
  assert.equal(round.kind, 'release');
  for (const key of ['head', 'main', 'develop', 'merge']) sha(round[key]);
  const names = [...publishOrder, 'site'];
  exact(round.targets, names);
  for (const t of round.targets) assert(['ship', 'skip'].includes(t.action) && t.reason?.trim());
  assert.deepEqual(evidence.approved, round);
  assert.deepEqual(evidence.current, round);
  exact(evidence.checks, [...gates, 'main push CI']);
  for (const c of evidence.checks) {
    assert.equal(c.result, 'success');
    assert.equal(c.base, round.main);
    assert.equal(c.head, c.name === 'main push CI' ? round.merge : round.head);
  }
  exact(evidence.ledger, names);
  const pending = [];
  const npm = round.targets.filter((t) => t.name !== 'site');
  assert(npm.every((t) => t.action === npm[0].action));
  if (npm[0].action === 'ship') {
    assert.match(round.version, /^\d+\.\d+\.\d+$/);
    assert.deepEqual(evidence.dryRun, {
      sha: round.merge,
      version: round.version,
      result: 'success',
    });
  }
  let partial = false;
  for (const name of names) {
    const record = evidence.ledger.find((r) => r.name === name);
    const action = round.targets.find((t) => t.name === name).action;
    assert.equal(record.sha, round.merge);
    if (action === 'skip') {
      assert.deepEqual(record, { name, sha: round.merge, state: 'skipped' });
      continue;
    }
    assert.equal(record.version, round.version);
    if (record.state === 'absent') {
      assert.deepEqual(record, {
        name,
        sha: round.merge,
        version: round.version,
        state: 'absent',
        attempt: 'never',
      });
      pending.push({ name, step: name === 'site' ? 'verify deploy' : 'original run' });
    } else {
      assert.equal(record.state, 'verified');
      assert.equal(record.attempt, 'accepted');
      assert.equal(record.provenance, true);
      assert.equal(record.integrity, true);
      assert.equal(typeof record.metadata, 'boolean');
      assert.deepEqual(Object.keys(record).sort(), [
        'attempt',
        'integrity',
        'metadata',
        'name',
        'provenance',
        'sha',
        'state',
        'version',
      ]);
      if (name !== 'site') {
        assert(
          !pending.some((step) => step.step === 'original run'),
          'Verified package after an unpublished predecessor',
        );
        partial = true;
      }
      if (!record.metadata) pending.push({ name, step: 'metadata' });
    }
  }
  if (partial && pending.some((x) => x.step === 'original run'))
    assert.equal(evidence.originalArtifactsVerified, true);
  return pending;
}
