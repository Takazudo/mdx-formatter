import {
  readdirSync,
  readFileSync,
  writeSync,
  lstatSync,
  openSync,
  closeSync,
  fstatSync,
  ftruncateSync,
  constants,
} from 'node:fs';
import { join, resolve as absolute, parse, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { load } from 'js-yaml';

// Use the semver implementation already pinned by the frozen ESLint toolchain.
const require = createRequire(import.meta.url);
export const semver = createRequire(require.resolve('eslint'))('semver');
const locks = {
  'pnpm-lock.yaml': 'pnpm',
  'package-lock.json': 'npm',
  'npm-shrinkwrap.json': 'npm',
  'yarn.lock': 'yarn',
  'bun.lock': 'bun',
};
const ignore =
  /^(?:\..*|node_modules|fixtures?|__fixtures__|snapshots|coverage|dist|build|target|out|cache|worktrees|vendor|tmp|wasm-pkg|pkg|pkg-bundler)$/;
export function inventory(root = '.') {
  const roots = [],
    manifests = [],
    manual = [];
  function scan(dir, owner) {
    const entries = readdirSync(join(root, dir), { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    if (dir !== '.' && entries.some((e) => e.name === '.git')) return;
    const files = entries.filter((e) => e.isFile()).map((e) => e.name);
    const local = files.filter((f) => Object.hasOwn(locks, f));
    if (local.length > 1) throw Error('Ambiguous lock root ' + dir);
    if (local.length) {
      owner = { dir, manager: locks[local[0]] };
      roots.push(owner);
    }
    for (const f of files) {
      const path = join(dir, f);
      if (f === 'pnpm-workspace.yaml') {
        const data = load(readFileSync(join(root, path), 'utf8'));
        for (const key of ['catalog', 'catalogs', 'overrides'])
          if (data?.[key]) manual.push({ path, key, value: data[key] });
      }
      if (f === 'ZUDO_DEPS_PINS.md') manual.push({ path, key: 'generated pins' });
      if (f !== 'package.json') continue;
      const raw = readFileSync(join(root, path), 'utf8');
      const data = JSON.parse(raw);
      for (const key of [
        'dependencies',
        'optionalDependencies',
        'devDependencies',
        'peerDependencies',
      ]) {
        if (!(key in data)) continue;
        const deps = data[key];
        if (
          !deps ||
          typeof deps !== 'object' ||
          Array.isArray(deps) ||
          Object.values(deps).some((v) => typeof v !== 'string' || !v.trim())
        )
          throw Error('Invalid dependencies ' + path);
      }
      if (!owner) throw Error('Missing lock root ' + path);
      manifests.push({ path, raw, data, owner });
      for (const key of ['overrides', 'resolutions', 'pnpm', 'peerDependencies'])
        if (data[key]) manual.push({ path, key, value: data[key] });
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || ignore.test(entry.name)) continue;
      const path = join(dir, entry.name);
      if (/^(?:templates?|examples?|generated|scaffolds?)$/.test(entry.name))
        manual.push({ path, key: 'template or generated' });
      else scan(path, owner);
    }
  }
  scan('.');
  return { root, roots, manifests, manual };
}

export function resolve(spec, doc) {
  const [, prefix, version] = spec.match(/^([~^]?)(\d.*)$/) ?? [];
  if (!version || semver.valid(version) !== version) return { reason: 'preserve' };
  const tags = doc?.['dist-tags'],
    latest = tags?.latest;
  const versions = Object.keys(doc?.versions ?? {})
    .filter((v) => semver.valid(v) === v)
    .sort(semver.rcompare);
  if (!versions.includes(latest) || semver.prerelease(latest)) throw Error('Invalid stable latest');
  const pre = semver.prerelease(version);
  let target = latest;
  if (pre) {
    const [line, channel] = version.split(/-(.*)/);
    if (versions.some((v) => !semver.prerelease(v) && semver.gte(v, line)))
      return { reason: 'graduation decision', hold: true };
    target = versions.find((v) => v.split('-')[0] === line && semver.prerelease(v)?.[0] === pre[0]);
    if (!target) return { reason: 'missing prerelease line', hold: true };
    const stale = tags[channel.split('.')[0]] !== target;
    return {
      next: semver.gt(target, version) ? prefix + target : spec,
      reason: stale ? 'stale prerelease tag' : 'same line',
      hold: stale,
    };
  }
  if (versions.some((v) => !semver.prerelease(v) && semver.gt(v, target)))
    return { reason: 'stale latest', hold: true };
  return {
    next: semver.gt(target, version) ? prefix + target : spec,
    reason: semver.lt(target, version) ? 'avoid downgrade' : 'stable latest',
  };
}

async function registry(name) {
  const r = await fetch('https://registry.npmjs.org/' + encodeURIComponent(name), {
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw Error(name + ' HTTP ' + r.status);
  return r.json();
}
export async function plan(inv, filters = ['all'], lookup = registry) {
  const cache = new Map(),
    rows = [],
    found = new Set();
  for (const { path, owner, data } of inv.manifests) {
    for (const key of [
      'dependencies',
      'devDependencies',
      'optionalDependencies',
      'peerDependencies',
    ]) {
      for (const [name, spec] of Object.entries(data[key] ?? {})) {
        if (!name.startsWith('@takazudo/') || (!filters.includes('all') && !filters.includes(name)))
          continue;
        found.add(name);
        const row = { path, root: owner.dir, key, name, spec };
        if (key === 'peerDependencies') rows.push({ ...row, reason: 'peer review' });
        else if (!semver.valid(spec.replace(/^[~^]/, '')) || !/^([~^]?)\d/.test(spec))
          rows.push({ ...row, reason: 'preserve' });
        else {
          if (!cache.has(name)) cache.set(name, await lookup(name));
          rows.push({ ...row, ...resolve(spec, cache.get(name)) });
        }
      }
    }
  }
  for (const f of filters) if (f !== 'all' && !found.has(f)) throw Error('Unknown package ' + f);
  const digest = createHash('sha256')
    .update(JSON.stringify([inv, rows]))
    .digest('hex');
  return { roots: inv.roots, manual: inv.manual, rows, digest };
}
// Snapshot identities before registry I/O. Revalidate the whole path and the
// opened descriptor, so a replacement with identical contents is still refused.
function identity(file, descriptor) {
  const path = absolute(file);
  let dir = parse(path).root;
  const parts = path.slice(dir.length).split(sep);
  const ids = [];
  for (const part of parts.slice(0, -1)) {
    dir = join(dir, part);
    const stat = lstatSync(dir, { bigint: true });
    if (!stat.isDirectory()) throw Error('Unsafe directory ' + dir);
    ids.push(stat.dev + ':' + stat.ino);
  }
  const leaf = lstatSync(path, { bigint: true });
  if (!leaf.isFile() || leaf.nlink !== 1n) throw Error('Unsafe manifest ' + path);
  if (descriptor !== undefined) {
    const opened = fstatSync(descriptor, { bigint: true });
    if (opened.dev !== leaf.dev || opened.ino !== leaf.ino || opened.nlink !== 1n)
      throw Error('Changed ' + path);
  }
  return [...ids, leaf.dev + ':' + leaf.ino].join('/');
}
export async function run(args, root = '.', lookup = registry) {
  const filters = args.filter((a) => !a.startsWith('--'));
  for (const a of args)
    if (
      a.startsWith('--') &&
      !['--apply', '--dry-run', '--json'].includes(a) &&
      !/^--review=[a-f0-9]{64}$/.test(a)
    )
      throw Error(a);
  const inv = inventory(root);
  const apply = args.includes('--apply') && !args.includes('--dry-run');
  const original = new Map();
  if (apply)
    for (const { path } of inv.manifests) {
      const file = join(root, path);
      original.set(file, identity(file));
    }
  const report = await plan(inv, filters.length ? filters : ['all'], lookup);
  if (apply) {
    if (!args.includes('--review=' + report.digest) || report.rows.some((r) => r.hold))
      throw Error('Review required');
    const writes = [];
    for (const { path, raw, data } of inv.manifests) {
      const edits = report.rows.filter((r) => r.path === path && r.next && r.next !== r.spec);
      if (!edits.length) continue;
      const file = join(root, path);
      if (identity(file) !== original.get(file) || readFileSync(file, 'utf8') !== raw)
        throw Error('Changed ' + file);
      for (const { key, name, next } of edits) data[key][name] = next;
      writes.push([
        file,
        raw,
        JSON.stringify(data, null, raw.match(/\n([ \t]+)"/)?.[1] ?? 2) + '\n',
      ]);
    }
    for (const [file, raw, text] of writes) {
      const fd = openSync(file, constants.O_RDWR | constants.O_NOFOLLOW);
      try {
        if (readFileSync(fd, 'utf8') !== raw || identity(file, fd) !== original.get(file))
          throw Error('Changed ' + file);
        const bytes = Buffer.from(text);
        for (let offset = 0; offset < bytes.length;) {
          const n = writeSync(fd, bytes, offset, bytes.length - offset, offset);
          if (!n) throw Error('Incomplete write ' + file);
          offset += n;
        }
        ftruncateSync(fd, bytes.length);
      } finally {
        closeSync(fd);
      }
    }
  }
  return report;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = await run(process.argv.slice(2));
  if (process.argv.includes('--json')) console.log(JSON.stringify(report));
  else {
    console.table(report.rows);
    console.log(report.roots, report.manual, '--review=' + report.digest);
  }
}
