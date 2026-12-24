import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  RegistryUnknownError,
  assertNoDowngrade,
  initialPublishTag,
  npmRegistry,
  packages,
  publishExactVersion,
  releaseTags,
  repairLatest,
  repairPackages,
  synchronizeRelease,
} from './tags.mjs';

function registry({
  versions = ['1.2.1', '1.3.0-next.4'],
  latest = '1.2.1',
  next = '1.3.0-next.4',
} = {}) {
  const state = new Map(
    packages.map((pkg) => [pkg, { versions: [...versions], tags: { latest, next } }]),
  );
  const calls = [];
  return {
    state,
    calls,
    async versionExists(pkg, version) {
      return state.get(pkg).versions.includes(version);
    },
    async versionInfo(pkg, version) {
      const entry = state.get(pkg);
      return entry.versions.includes(version)
        ? { version, dist: { integrity: entry.integrity?.[version] ?? `sha512-${version}` } }
        : null;
    },
    async versions(pkg) {
      return state.get(pkg).versions;
    },
    async tags(pkg) {
      return { ...state.get(pkg).tags };
    },
    async add(pkg, version, tag) {
      calls.push({ pkg, version, tag });
      state.get(pkg).tags[tag] = version;
    },
  };
}

const instant = { attempts: 3, wait: async () => {} };

test('exact-version publish compares bytes, never just existence', async () => {
  const npm = registry();
  let calls = 0;
  const pkg = packages[0];
  const opts = { integrity: 'sha512-1.2.1', retryOptions: instant };
  assert.equal(
    await publishExactVersion(npm, pkg, '1.2.1', () => calls++, opts),
    'already published',
  );
  assert.equal(calls, 0);
  await assert.rejects(
    publishExactVersion(npm, pkg, '1.2.1', () => calls++, { ...opts, integrity: 'sha512-other' }),
    /different bytes/,
  );
  assert.equal(calls, 0);
  const publish = (v) => () => {
    calls++;
    npm.state.get(pkg).versions.push(v);
  };
  assert.equal(
    await publishExactVersion(npm, pkg, '1.3.0', publish('1.3.0'), {
      ...opts,
      integrity: 'sha512-1.3.0',
    }),
    'published',
  );
  assert.equal(
    await publishExactVersion(
      npm,
      pkg,
      '1.4.0',
      () => {
        publish('1.4.0')();
        throw new Error('lost response after registry accepted publish');
      },
      { ...opts, integrity: 'sha512-1.4.0' },
    ),
    'appeared during publish',
  );
  await assert.rejects(
    publishExactVersion(
      npm,
      pkg,
      '1.5.0',
      () => {
        calls++;
        throw new Error('real failure');
      },
      { ...opts, integrity: 'sha512-1.5.0' },
    ),
    /Failed to publish/,
  );
  await assert.rejects(
    publishExactVersion(npm, pkg, '1.6.0', () => {}, {}),
    /integrity is required/,
  );
  assert.equal(calls, 3);
});

test('a publish whose upload never becomes visible fails instead of continuing', async () => {
  const npm = registry();
  await assert.rejects(
    publishExactVersion(npm, packages[1], '1.3.0', () => {}, {
      integrity: 'sha512-1.3.0',
      retryOptions: instant,
    }),
    /visibility failed/,
  );
});

test('a registry read error during publish stops before uploading', async () => {
  const npm = registry();
  npm.versionInfo = async () => {
    throw new RegistryUnknownError('HTTP 503');
  };
  let calls = 0;
  await assert.rejects(
    publishExactVersion(npm, packages[0], '1.3.0', () => calls++, {
      integrity: 'sha512-x',
      retryOptions: instant,
    }),
    RegistryUnknownError,
  );
  assert.equal(calls, 0);
});

test('any prerelease suffix publishes under next, then promotes both tags', async () => {
  assert.equal(initialPublishTag('1.3.0-next.4'), 'next');
  assert.equal(initialPublishTag('1.3.0-beta.2'), 'next');
  assert.deepEqual(releaseTags('1.3.0-next.4'), ['latest', 'next']);
  assert.deepEqual(releaseTags('1.3.0-beta.2'), ['latest', 'next']);
  for (const version of ['1.3.0-next.4', '1.3.0-beta.2']) {
    const npm = registry({ versions: ['1.2.1', version], next: version });
    await synchronizeRelease(npm, version, instant);
    assert.equal(npm.calls.length, packages.length * 2);
    for (const pkg of packages)
      assert.deepEqual(await npm.tags(pkg), { latest: version, next: version });
  }
});

test('stable release promotes latest and next for all packages', async () => {
  assert.equal(initialPublishTag('1.3.0'), 'latest');
  assert.deepEqual(releaseTags('1.3.0'), ['latest', 'next']);
  const npm = registry({ versions: ['1.2.1', '1.3.0'] });
  await synchronizeRelease(npm, '1.3.0', instant);
  assert.equal(npm.calls.length, packages.length * 2);
  for (const pkg of packages)
    assert.deepEqual(await npm.tags(pkg), { latest: '1.3.0', next: '1.3.0' });
});

test('partial update can be retried and tag-add failure fails visibly', async () => {
  const npm = registry();
  let fail = true;
  const original = npm.add;
  npm.add = async (pkg, version, tag) => {
    if (pkg === packages[2] && fail) throw new Error('registry unavailable');
    return original(pkg, version, tag);
  };
  await assert.rejects(synchronizeRelease(npm, '1.3.0-next.4', instant), /failed after 3 attempts/);
  assert.equal((await npm.tags(packages[0])).next, '1.3.0-next.4');
  fail = false;
  await synchronizeRelease(npm, '1.3.0-next.4', instant);
  assert.equal(npm.calls.length, 4 + packages.length * 2);
});

test('visibility retries tolerate propagation, then fail when a package stays absent', async () => {
  const npm = registry();
  let reads = 0;
  const original = npm.versionExists;
  npm.versionExists = async (pkg, version) =>
    pkg === packages[0] && ++reads < 3 ? false : original(pkg, version);
  await synchronizeRelease(npm, '1.3.0-next.4', instant);
  assert.equal(reads, 3);
  npm.state.get(packages[4]).versions = ['1.2.1'];
  await assert.rejects(synchronizeRelease(npm, '1.3.0-next.4', instant), /visibility failed/);
});

test('prerelease release creates latest when it is absent', async () => {
  const npm = registry();
  for (const pkg of packages) delete npm.state.get(pkg).tags.latest;
  await synchronizeRelease(npm, '1.3.0-next.4', instant);
  for (const pkg of packages) assert.equal((await npm.tags(pkg)).latest, '1.3.0-next.4');
});

test('release refuses a newer latest and detects concurrent latest changes', async () => {
  const npm = registry({ versions: ['1.2.1', '1.3.0'] });
  npm.state.get(packages[0]).tags.latest = '2.0.0';
  await assert.rejects(synchronizeRelease(npm, '1.3.0', instant), /refusing to downgrade/);
  const other = registry();
  const original = other.add;
  other.add = async (...args) => {
    await original(...args);
    if (args[0] === packages[4]) other.state.get(packages[0]).tags.latest = '1.3.0';
  };
  await assert.rejects(synchronizeRelease(other, '1.3.0-next.4', instant), /verification failed/);
});

test('repair validates its five packages before writing, preserves next, and supports dry run', async () => {
  const npm = registry({ latest: '1.3.0-next.4' });
  const plan = [];
  await repairLatest(npm, '1.2.1', { dryRun: true, log: (line) => plan.push(line) });
  assert.equal(npm.calls.length, 0);
  assert.equal(plan.length, 5);
  await repairLatest(npm, '1.2.1');
  assert.equal(npm.calls.length, 5);
  for (const pkg of repairPackages)
    assert.deepEqual(await npm.tags(pkg), { latest: '1.2.1', next: '1.3.0-next.4' });
  await repairLatest(npm, '1.2.1');
  assert.equal(npm.calls.length, 5);
});

test('repair rejects absent stable target, newer stable, and concurrent tag state', async () => {
  const npm = registry({ latest: '1.3.0-next.4' });
  npm.state.get(repairPackages[4]).versions = ['1.3.0-next.4'];
  await assert.rejects(repairLatest(npm, '1.2.1'), /newest stable is absent/);
  assert.equal(npm.calls.length, 0);
  npm.state.get(repairPackages[4]).versions = ['1.2.1', '1.3.0'];
  await assert.rejects(repairLatest(npm, '1.2.1'), /newest stable is 1.3.0/);
  assert.equal(npm.calls.length, 0);
  npm.state.get(repairPackages[4]).versions = ['1.2.1'];
  npm.state.get(repairPackages[0]).tags.latest = '2.0.0';
  await assert.rejects(repairLatest(npm, '1.2.1'), /latest 2.0.0 is newer/);
  npm.state.get(repairPackages[0]).tags.latest = '1.3.0-next.4';
  const original = npm.tags;
  let calls = 0;
  npm.tags = async (pkg) => {
    const value = await original(pkg);
    if (pkg === repairPackages[0] && ++calls === 2) value.next = 'changed';
    return value;
  };
  await assert.rejects(repairLatest(npm, '1.2.1'), /tags changed after preflight/);
  assert.equal(npm.calls.length, 0);
});

test('repair reports partial failure and can resume safely', async () => {
  const npm = registry({ latest: '1.3.0-next.4' });
  const original = npm.add;
  let fail = true;
  npm.add = async (...args) => {
    if (args[0] === repairPackages[2] && fail) throw new Error('no write');
    await original(...args);
  };
  await assert.rejects(
    repairLatest(npm, '1.2.1'),
    /Tag repair incomplete. Updated: .*darwin-arm64/,
  );
  fail = false;
  await repairLatest(npm, '1.2.1');
  for (const pkg of repairPackages) assert.equal((await npm.tags(pkg)).latest, '1.2.1');
});

test('repair waits for registry tag propagation after a successful write', async () => {
  const npm = registry({ latest: '1.3.0-next.4' });
  const originalAdd = npm.add;
  const originalTags = npm.tags;
  let staleReads = 0;
  npm.add = async (...args) => {
    await originalAdd(...args);
    if (args[0] === repairPackages[0]) staleReads = 2;
  };
  npm.tags = async (pkg) => {
    if (pkg === repairPackages[0] && staleReads > 0) {
      staleReads--;
      return { latest: '1.3.0-next.4', next: '1.3.0-next.4' };
    }
    return originalTags(pkg);
  };

  await repairLatest(npm, '1.2.1', { retryOptions: instant });
  assert.equal(staleReads, 0);
  assert.equal(npm.calls.length, 5);
  for (const pkg of repairPackages) assert.equal((await npm.tags(pkg)).latest, '1.2.1');
});

test('repair reports a write whose tag never becomes visible', async () => {
  const npm = registry({ latest: '1.3.0-next.4' });
  const originalAdd = npm.add;
  const originalTags = npm.tags;
  let wrote = false;
  npm.add = async (...args) => {
    await originalAdd(...args);
    wrote = true;
  };
  npm.tags = async (pkg) =>
    wrote && pkg === repairPackages[0]
      ? { latest: '1.3.0-next.4', next: '1.3.0-next.4' }
      : originalTags(pkg);

  await assert.rejects(
    repairLatest(npm, '1.2.1', { retryOptions: instant }),
    /Tag repair incomplete.*latest did not resolve to 1.2.1/,
  );
  assert.equal(npm.calls.length, 1);
});

test('repair covers only the packages of the 2026 incident', async () => {
  assert.equal(repairPackages.length, 5);
  const npm = registry({ latest: '1.3.0-next.4' });
  await repairLatest(npm, '1.2.1');
  for (const pkg of packages.filter((p) => !repairPackages.includes(p)))
    assert.deepEqual(await npm.tags(pkg), { latest: '1.3.0-next.4', next: '1.3.0-next.4' });
});

test('old prerelease rerun cannot move next backwards', async () => {
  const npm = registry({
    versions: ['1.2.1', '1.3.0-next.4', '1.3.0-next.5'],
    next: '1.3.0-next.5',
  });
  await assert.rejects(
    synchronizeRelease(npm, '1.3.0-next.4', instant),
    /refusing to downgrade next/,
  );
  assert.equal(npm.calls.length, 0);
});

test('a package that is new to the release line gets both tags', async () => {
  const npm = registry({ versions: ['1.4.0', '2.0.0'], latest: '1.4.0', next: '1.4.0' });
  const wasm = npm.state.get('@takazudo/mdx-formatter-wasm');
  Object.assign(wasm, { versions: ['1.0.0', '2.0.0'], tags: { latest: '1.0.0' } });
  const arm = npm.state.get('@takazudo/mdx-formatter-linux-arm64-gnu');
  Object.assign(arm, { versions: ['0.0.0-stage', '0.0.1', '2.0.0'], tags: { latest: '0.0.1' } });
  await assertNoDowngrade(npm, '2.0.0');
  await synchronizeRelease(npm, '2.0.0', instant);
  for (const pkg of packages)
    assert.deepEqual(await npm.tags(pkg), { latest: '2.0.0', next: '2.0.0' });
});

function fakeFetch(responses) {
  const queue = [...responses];
  return async () => {
    const next = queue.shift();
    if (next instanceof Error) throw next;
    return {
      status: next.status,
      async json() {
        if (next.body === undefined) throw new SyntaxError('Unexpected end of JSON input');
        return next.body;
      },
    };
  };
}

const packument = (pkg, versions = { '1.3.0': { dist: { integrity: 'sha512-a' } } }) => ({
  name: pkg,
  versions,
  'dist-tags': { latest: '1.3.0', next: '1.3.0' },
});

test('regression: a registry read error is never reported as "not published"', async () => {
  const pkg = packages[0];
  for (const failure of [
    new TypeError('fetch failed'),
    { status: 401 },
    { status: 403 },
    { status: 404 },
    { status: 429 },
    { status: 500 },
    { status: 503 },
    { status: 200 },
    { status: 200, body: { name: 'other', versions: {}, 'dist-tags': {} } },
    { status: 200, body: { name: pkg } },
  ]) {
    const npm = npmRegistry({ fetchImpl: fakeFetch([failure]) });
    await assert.rejects(
      npm.versionExists(pkg, '1.3.0'),
      RegistryUnknownError,
      JSON.stringify(failure),
    );
  }
});

test('registry reads separate published and definitely absent versions', async () => {
  const pkg = packages[0];
  const npm = npmRegistry({
    fetchImpl: fakeFetch([
      { status: 200, body: packument(pkg) },
      { status: 200, body: packument(pkg) },
    ]),
  });
  assert.equal(await npm.versionExists(pkg, '1.3.0'), true);
  assert.equal(await npm.versionInfo(pkg, '1.3.1'), null);
});

test('downgrade guard refuses before any publish when latest or next is newer', async () => {
  const npm = registry({ versions: ['1.3.0', '1.4.0'], latest: '1.4.0', next: '1.4.0' });
  await assert.rejects(assertNoDowngrade(npm, '1.3.1'), /refusing to downgrade latest from 1.4.0/);
  await assertNoDowngrade(
    registry({ versions: ['1.3.0'], latest: '1.3.0', next: '1.3.0' }),
    '1.3.1',
  );
});
