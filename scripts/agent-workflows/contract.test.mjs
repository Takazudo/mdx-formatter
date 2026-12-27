import test from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  linkSync,
  renameSync,
  readdirSync,
} from 'node:fs';
import { execFileSync } from 'node:child_process';
import { load } from 'js-yaml';
import { check, names, scopes } from './check.mjs';
import { inventory, resolve, run } from './resolve-bumps.mjs';
import { audit, composite } from './dependencies.mjs';
import { remaining, gates } from './delivery.mjs';
import { publishOrder } from '../release/package-list.mjs';

const read = (p) => readFileSync(p, 'utf8');
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'workflows-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  function put(path, data) {
    const file = join(root, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data));
  }
  return { root, put };
}

test('ordinary scoped guides and canonical adapters regenerate without HOME', (t) => {
  check();
  const { root, put } = fixture(t);
  for (const dir of scopes)
    for (const f of ['AGENTS.md', 'CLAUDE.md']) put(dir + '/' + f, read(dir + '/' + f));
  for (const n of names) {
    const p = '.agents/skills/' + n + '/SKILL.md';
    put(p, read(p));
  }
  check(root, true);
  const snapshot = () =>
    readdirSync(root, { recursive: true })
      .filter((p) => p.endsWith('.md'))
      .map((p) => read(join(root, p)));
  const first = snapshot();
  check(root, true);
  assert.deepEqual(snapshot(), first);
  for (const client of ['.claude', '.grok'])
    for (const n of [...names, 'l-make-release']) {
      const text = read(join(root, client, 'skills', n, 'SKILL.md'));
      const args = 'minor --confirm "a b" --dry-run';
      assert.equal(
        text
          .trim()
          .split('\n')
          .at(-1)
          .replace('$ARGUMENTS', () => args),
        args,
      );
    }
  for (const p of [
    'CLAUDE.md',
    'doc/CLAUDE.md',
    'src/AGENTS.md',
    '.claude/skills/l-release/SKILL.md',
    '.agents/skills/l-zudo-bump/SKILL.md',
  ]) {
    const original = read(join(root, p));
    put(p, '@CLAUDE.md\n');
    assert.throws(() => check(root));
    rmSync(join(root, p));
    assert.throws(() => check(root));
    put(p, original);
  }
  const alias = '.codex/skills/other/SKILL.md';
  put(alias, '---\nname: unrelated\n---\n');
  check(root);
  for (const yaml of [
    '"name": l-release',
    'name: "l-\\u0072elease"',
    '{name: l-release}',
    'name: >-\n  l-release',
    "name: 'l-release'",
  ]) {
    put(alias, '---\n' + yaml + '\n---\n');
    assert.throws(() => check(root), yaml);
  }
  rmSync(join(root, alias));
  const adapter = join(root, '.grok/skills/l-release/SKILL.md');
  rmSync(adapter);
  linkSync(join(root, '.claude/skills/l-release/SKILL.md'), adapter);
  assert.throws(() => check(root));
  assert.throws(() => check(root, true));
});

test('site and package allowlists exclude internal procedures', () => {
  const doc = read('doc/zfb.config.ts')
    .split('docSources:')[1]
    .split('defaultLocaleOnlyPrefixes')[0];
  assert.doesNotMatch(doc, /preset|scanRoot|\.agents|\*/);
  assert.match(doc, /include: \["l-b4push\/SKILL.md", "l-design-system\/SKILL.md"\]/);
  for (const dir of ['.', ...readdirSync('npm').map((n) => 'npm/' + n)]) {
    const files = JSON.parse(read(dir + '/package.json')).files;
    assert(files?.length);
    for (const f of files) assert.doesNotMatch(f, /agents|claude|grok|scripts|^\*|^\.\//i);
  }
});

const registry = {
  'dist-tags': { latest: '1.2.0', next: '2.0.0-next.9' },
  versions: { '1.2.0': {}, '2.0.0-next.9': {}, '2.0.0-next.10': {} },
};
test('stable, semver prereleases, graduation and opaque specs', () => {
  for (const p of ['', '^', '~']) assert.equal(resolve(p + '1.0.0', registry).next, p + '1.2.0');
  assert.equal(resolve('2.0.0-next.9', registry).next, '2.0.0-next.10');
  assert(resolve('2.0.0-next.9', registry).hold);
  assert(resolve('1.2.0-next.1', registry).hold);
  assert.equal(resolve('1.3.0', registry).next, '1.3.0');
  for (const spec of [
    'workspace:*',
    'catalog:',
    'npm:alias@1',
    'file:here',
    'link:a',
    'next',
    '1.x',
    'https://example.org',
    'git+ssh://host',
  ])
    assert.equal(resolve(spec, registry).reason, 'preserve');
});

test('nested roots, manual pins, no partial or dry writes', async (t) => {
  const { root, put } = fixture(t);
  const name = '@takazudo/a';
  put('pnpm-lock.yaml', '');
  put('pnpm-workspace.yaml', 'catalog:\n  foo: 1');
  put('package.json', { dependencies: { [name]: '^1.0.0' }, peerDependencies: { [name]: '^1' } });
  put('doc/package-lock.json', {});
  put('doc/package.json', { devDependencies: { '@takazudo/b': '1.0.0' } });
  put('ZUDO_DEPS_PINS.md', 'pin');
  for (const d of ['templates', 'fixtures', 'node_modules', 'dist', 'repo'])
    put(d + '/package.json', 'invalid');
  put('repo/.git', '');
  symlinkSync(root, join(root, 'loop'), 'dir');
  const snapshot = () =>
    readdirSync(root, { recursive: true }).map((p) => [
      p,
      p.endsWith('json') || p.endsWith('.md') || p.endsWith('yaml') ? read(join(root, p)) : '',
    ]);
  const before = snapshot();
  const inv = inventory(root);
  assert.equal(inv.roots.length, 2);
  assert.equal(inv.manifests.length, 2);
  assert.equal(inv.manual.length, 4);
  const report = await run([name, '--apply', '--dry-run', '--json'], root, async () => registry);
  assert.equal(report.rows[1].reason, 'peer review');
  assert.equal(report.rows.length, 2);
  await assert.rejects(run(['--apply'], root, async (n) => (n === name ? registry : null)));
  await assert.rejects(run(['--apply'], root, async () => registry));
  assert.deepEqual(snapshot(), before);
  await run([name, '--apply', '--review=' + report.digest], root, async () => registry);
  assert.equal(JSON.parse(read(join(root, 'package.json'))).dependencies[name], '^1.2.0');
  for (const bad of [null, 1, false, [], {}]) {
    put('doc/package.json', { dependencies: { [name]: bad } });
    assert.throws(() => inventory(root));
  }
});

function mock(count) {
  return {
    status: count ? 1 : 0,
    stdout: JSON.stringify({
      metadata: { vulnerabilities: { info: 0, low: 0, moderate: 0, high: count, critical: 0 } },
    }),
  };
}
test('one composite resolution, native advisory delta and unknown status', async (t) => {
  const { root, put } = fixture(t);
  put('pnpm-lock.yaml', '');
  put('package.json', {});
  let runs = 0,
    writes = 0;
  const options = {
    root,
    resolve: () => {
      runs++;
      return { rows: [] };
    },
    report: () => mock(writes ? 0 : 2),
    applyReviewed: () => writes++,
  };
  await composite(options);
  assert.deepEqual([runs, writes], [1, 0]);
  const result = await composite({ ...options, dryRun: false });
  assert.deepEqual([runs, writes, result.before[0].count, result.after[0].count], [2, 1, 2, 0]);
  for (const bad of [undefined, null, false, -1, '0', 0.5, {}])
    assert.throws(() => audit(mock(bad)));
  await assert.rejects(
    composite({
      ...options,
      dryRun: false,
      report: () => ({ status: 1, stdout: '{"error":"registry"}' }),
    }),
  );
  assert.equal(writes, 1);
});

test('actual policy and workflow routes', () => {
  const policy = load(read('pnpm-workspace.yaml'));
  assert.equal(policy.minimumReleaseAge, 1440);
  assert.deepEqual(policy.minimumReleaseAgeExclude, ['@takazudo/*']);
  const allowed = (name, hours) =>
    hours * 60 >= policy.minimumReleaseAge ||
    policy.minimumReleaseAgeExclude.some((p) => name.startsWith(p.slice(0, -1)));
  assert(allowed('@takazudo/new', 1));
  assert(!allowed('@other/new', 1));
  assert(!allowed('create-new', 1));
  assert(allowed('normal', 25));
  const workflow = (name) => load(read('.github/workflows/' + name + '.yml'));
  const ci = workflow('ci'),
    preview = workflow('pr-preview');
  for (const w of [ci, preview]) {
    assert.deepEqual(w.on.pull_request, { branches: ['main', 'develop'] });
    assert(!w.jobs[Object.keys(w.jobs)[0]].if);
  }
  assert.deepEqual(
    [
      ...ci.jobs.test.strategy.matrix['node-version'].map((n) => 'test (' + n + ')'),
      preview.jobs.build.name,
    ],
    gates,
  );
  assert(
    ci.jobs.test.steps.some(
      (s) => !s.if && s.run === 'node scripts/sync-napi-versions.mjs --check',
    ),
  );
  assert.deepEqual(workflow('main-deploy').on, { push: { branches: ['main'] } });
  assert.deepEqual(workflow('release').on.push, { tags: ['v*'] });
  assert.deepEqual(Object.keys(workflow('release-coordinator').on), ['workflow_dispatch']);
  assert.equal(workflow('repair-tags').jobs.plan.if, "github.ref == 'refs/heads/main'");
  assert.match(preview.jobs.deploy.steps.map((s) => s.run).join(' '), /versions upload/);
});

function candidate() {
  const round = {
    base: 'main',
    kind: 'release',
    head: 'a'.repeat(40),
    main: 'b'.repeat(40),
    develop: 'c'.repeat(40),
    merge: 'd'.repeat(40),
    version: '3.0.0',
    targets: [...publishOrder, 'site'].map((name) => ({ name, action: 'ship', reason: 'feature' })),
  };
  const evidence = {
    approved: structuredClone(round),
    current: structuredClone(round),
    checks: [...gates, 'main push CI'].map((name) => ({
      name,
      head: name === 'main push CI' ? round.merge : round.head,
      base: round.main,
      result: 'success',
    })),
    dryRun: { version: round.version, sha: round.merge, result: 'success' },
    ledger: round.targets.map(({ name }) => ({
      name,
      sha: round.merge,
      version: round.version,
      state: 'absent',
      attempt: 'never',
    })),
  };
  return { round, evidence };
}
test('feature and sync never write, stale or incomplete evidence blocks before any write', () => {
  const writes = [];
  function fake(round, evidence) {
    for (const step of remaining(round, evidence)) writes.push(step);
  }
  for (const kind of ['feature', 'sync']) fake({ base: 'develop', kind });
  for (const mutate of [
    (e) => (e.checks[1].result = 'skipped'),
    (e) => e.checks.pop(),
    (e) => (e.current.main = 'e'.repeat(40)),
    (e) => (e.current.head = 'f'.repeat(40)),
    (e) => e.approved.targets.pop(),
    (e) => (e.approved.targets[0].action = 'skip'),
    (e) => (e.dryRun.sha = 'e'.repeat(40)),
    (e) => e.ledger.pop(),
    (e) => e.ledger.push(e.ledger[0]),
    (e) => (e.ledger[2].name = e.ledger[1].name),
    (e) => (e.ledger.at(-1).state = 'unknown'),
    (e) => delete e.ledger[0].attempt,
    (e) => (e.ledger[0].attempt = 'failed'),
    (e) => (e.ledger[0].integrity = true),
    (e) => (e.ledger[0].version = '2.0.0'),
  ]) {
    const { round, evidence } = candidate();
    mutate(evidence);
    assert.throws(() => fake(round, evidence));
  }
  assert.deepEqual(writes, []);
  const { round, evidence } = candidate();
  const bot = 'f'.repeat(40);
  round.head = evidence.current.head = evidence.approved.head = bot;
  assert.throws(() => fake(round, evidence));
  for (const check of evidence.checks.slice(0, -1)) check.head = bot;
  fake(round, evidence);
  assert.equal(writes.length, 8);
});
test('interruption resumes at second package and never resends verified bytes', () => {
  const { round, evidence } = candidate();
  Object.assign(evidence.ledger[0], {
    state: 'verified',
    attempt: 'accepted',
    integrity: true,
    provenance: true,
    metadata: true,
  });
  assert.throws(() => remaining(round, evidence));
  evidence.originalArtifactsVerified = true;
  assert.equal(remaining(round, evidence)[0].name, publishOrder[1]);
  evidence.ledger[0].metadata = false;
  assert.deepEqual(remaining(round, evidence)[0], { name: publishOrder[0], step: 'metadata' });
  evidence.ledger[0].provenance = false;
  assert.throws(() => remaining(round, evidence));
});
test('independent writers use create-only ref and preserve frozen develop', (t) => {
  const { root } = fixture(t);
  const git = (...args) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: 'pipe' }).trim();
  git('init', '-b', 'main');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'user.name', 'fixture');
  git('commit', '--allow-empty', '-m', 'main');
  const m = git('rev-parse', 'HEAD');
  git('switch', '-c', 'develop');
  git('commit', '--allow-empty', '-m', 'frozen');
  const d = git('rev-parse', 'HEAD');
  const claim = () => git('update-ref', 'refs/heads/release/round', m, '0'.repeat(40));
  claim();
  git('commit', '--allow-empty', '-m', 'later');
  git('switch', 'release/round');
  git('merge', '--no-ff', d, '-m', 'round');
  assert.throws(claim);
  assert.equal(git('rev-parse', 'HEAD^2'), d);
  assert.equal(git('log', 'HEAD..develop', '--format=%s'), 'later');
});

test('coordinator gate requires successful dry run at same version, SHA and control', async () => {
  const { verify } = await import('./verify-dry-run.mjs');
  const env = { VERSION: '2.0.1', SHA: 'a'.repeat(40), GITHUB_SHA: 'b'.repeat(40) };
  const run = {
    path: '.github/workflows/release-coordinator.yml',
    event: 'workflow_dispatch',
    head_branch: 'main',
    head_sha: env.GITHUB_SHA,
    display_title: 'Release coordinator v2.0.1 @ ' + env.SHA + ' (dry run)',
    status: 'completed',
    conclusion: 'success',
  };
  const result = { workflow_runs: [run] };
  verify(result, env);
  for (const field of Object.keys(env))
    assert.throws(() =>
      verify(result, { ...env, [field]: field === 'VERSION' ? '2.0.2' : 'c'.repeat(40) }),
    );
  for (const bad of [
    { head_branch: 'develop' },
    { conclusion: 'skipped' },
    { status: 'queued' },
    { event: 'push' },
  ])
    assert.throws(() => verify({ workflow_runs: [{ ...run, ...bad }] }, env));
  const gate = load(read('.github/workflows/release-coordinator.yml')).jobs.gate;
  assert(
    gate.steps.some(
      (s) => s.if === 'inputs.dry_run == false' && s.run.includes('verify-dry-run.mjs'),
    ),
  );
});

for (const swap of ['ancestor', 'hardlink', 'identical replacement'])
  test('approved apply rejects ' + swap + ' during lookup', async (t) => {
    const { root, put } = fixture(t);
    const project = join(root, 'project');
    const raw = JSON.stringify({ dependencies: { '@takazudo/a': '1.0.0' } });
    put('project/pnpm-lock.yaml', '');
    put('project/package.json', raw);
    put('project/docs/site/package.json', raw);
    put('outside/site/package.json', raw);
    const leaf = join(project, 'docs/site/package.json');
    const outside = join(root, 'outside/site/package.json');
    const review = await run([], project, async () => registry);
    await assert.rejects(
      run(['--apply', '--review=' + review.digest], project, async () => {
        if (swap === 'ancestor') {
          renameSync(join(project, 'docs'), join(root, 'old'));
          symlinkSync(join(root, 'outside'), join(project, 'docs'), 'dir');
        } else {
          renameSync(leaf, join(root, 'old'));
          if (swap === 'hardlink') linkSync(outside, leaf);
          else writeFileSync(leaf, raw);
        }
        return registry;
      }),
    );
    for (const file of [leaf, outside, join(project, 'package.json')])
      assert.equal(read(file), raw);
  });

test('a verified package cannot follow a gap in publication order', () => {
  for (let i = 1; i < publishOrder.length; i++) {
    const { round, evidence } = candidate();
    Object.assign(evidence.ledger[i], {
      state: 'verified',
      attempt: 'accepted',
      provenance: true,
      integrity: true,
      metadata: true,
    });
    evidence.originalArtifactsVerified = true;
    assert.throws(() => remaining(round, evidence));
  }
});
test('skips reject stale attempts and conflicting evidence', () => {
  const { round, evidence } = candidate();
  for (const r of [round, evidence.approved, evidence.current]) r.targets.at(-1).action = 'skip';
  const skipped = { name: 'site', state: 'skipped', sha: round.merge };
  evidence.ledger.splice(-1, 1, skipped);
  assert.equal(remaining(round, evidence).length, publishOrder.length);
  for (const stale of [
    { attempt: 'failed' },
    { version: '1.0.0' },
    { provenance: false },
    { integrity: false },
    { metadata: true },
  ]) {
    evidence.ledger.splice(-1, 1, { ...skipped, ...stale });
    assert.throws(() => remaining(round, evidence));
  }
});
