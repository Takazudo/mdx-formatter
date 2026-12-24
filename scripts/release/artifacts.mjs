// Pack the release tarballs once, verify them, and record their
// integrity in a manifest. The publish job uploads exactly these files.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { NATIVES, ROOT_PACKAGE, WASM, publishOrder } from './package-list.mjs';

export const MANIFEST_FILE = 'release-manifest.json';

export function integrityOf(buffer) {
  return `sha512-${createHash('sha512').update(buffer).digest('base64')}`;
}

/**
 * Identify a native module by its header: { format, arch } or null.
 * Machine codes: Mach-O cputype, ELF e_machine, PE Machine.
 */
export function binaryFormat(buf) {
  if (!buf || buf.length < 64) return null;
  if (buf.readUInt32LE(0) === 0xfeedfacf) {
    const cpu = buf.readUInt32LE(4);
    return {
      format: 'macho',
      arch: cpu === 0x0100000c ? 'arm64' : cpu === 0x01000007 ? 'x64' : `0x${cpu.toString(16)}`,
    };
  }
  if (buf.readUInt32BE(0) === 0x7f454c46) {
    const machine = buf.readUInt16LE(18);
    return {
      format: 'elf',
      arch: machine === 0x3e ? 'x64' : machine === 0xb7 ? 'arm64' : `0x${machine.toString(16)}`,
    };
  }
  if (buf[0] === 0x4d && buf[1] === 0x5a) {
    const pe = buf.readUInt32LE(0x3c);
    if (pe + 6 > buf.length || buf.readUInt32BE(pe) !== 0x50450000) return null;
    const machine = buf.readUInt16LE(pe + 4);
    return {
      format: 'pe',
      arch: machine === 0x8664 ? 'x64' : machine === 0xaa64 ? 'arm64' : `0x${machine.toString(16)}`,
    };
  }
  return null;
}

/**
 * Newest glibc symbol version a binary asks for, as [major, minor] or null.
 * Reads the GLIBC_x.y names of its version table, as `objdump -T` prints them.
 */
export function requiredGlibc(binary) {
  let newest = null;
  for (const [, major, minor] of binary.toString('latin1').matchAll(/GLIBC_(\d+)\.(\d+)/g)) {
    const found = [Number(major), Number(minor)];
    if (!newest || compareGlibc(found, newest) > 0) newest = found;
  }
  return newest;
}

function compareGlibc(a, b) {
  return a[0] - b[0] || a[1] - b[1];
}

/** The ARM build must run on every system the x64 build runs on. */
export function checkGlibc(binaries) {
  const x64 = requiredGlibc(binaries.x64);
  const arm64 = requiredGlibc(binaries.arm64);
  if (!x64 || !arm64) return ['no glibc symbol versions found in a Linux binary'];
  if (compareGlibc(arm64, x64) > 0)
    return [
      `linux-arm64 needs glibc ${arm64.join('.')}, but linux-x64 needs only ${x64.join('.')}`,
    ];
  return [];
}

function hasWorkspaceProtocol(value) {
  return JSON.stringify(value).includes('workspace:');
}

/** Problems with the packed root package (empty list = OK). */
export function checkRootPackage(manifest, entries, version) {
  const problems = [];
  const has = (path) => entries.includes(`package/${path.replace(/^\.\//, '')}`);
  if (manifest.name !== ROOT_PACKAGE) problems.push(`name is ${manifest.name}`);
  if (manifest.version !== version)
    problems.push(`version is ${manifest.version}, expected ${version}`);
  if (hasWorkspaceProtocol(manifest))
    problems.push('packed package.json still contains workspace:');
  const optional = manifest.optionalDependencies ?? {};
  const expected = Object.fromEntries(NATIVES.map((n) => [n.name, version]));
  if (JSON.stringify(Object.keys(optional).sort()) !== JSON.stringify(Object.keys(expected).sort()))
    problems.push(`optionalDependencies are ${Object.keys(optional).join(', ') || 'empty'}`);
  for (const [name, range] of Object.entries(optional))
    if (range !== version)
      problems.push(`${name} is pinned to ${range}, expected exact ${version}`);
  for (const path of [
    'package.json',
    'README.md',
    'LICENSE',
    'format-stdin.js',
    'dist/index.js',
    'dist/index.d.ts',
    'dist/browser.js',
    'dist/browser.d.ts',
    'dist/cli.js',
  ])
    if (!has(path)) problems.push(`missing ${path}`);
  if (manifest.bin?.['mdx-formatter'] !== './dist/cli.js')
    problems.push('bin mdx-formatter is not ./dist/cli.js');
  if (manifest.types && !has(manifest.types)) problems.push(`types ${manifest.types} not packed`);
  for (const [subpath, target] of Object.entries(manifest.exports ?? {}))
    for (const file of Object.values(target))
      if (!has(file)) problems.push(`exports ${subpath} -> ${file} not packed`);
  const stray = entries.filter((e) =>
    /\.node$|^package\/(src|crates|test|npm|doc|scripts)\//.test(e),
  );
  if (stray.length) problems.push(`unexpected files packed: ${stray.join(', ')}`);
  return problems;
}

/** Problems with one packed platform package (empty list = OK). */
export function checkNativePackage(spec, manifest, entries, binary, version) {
  const problems = [];
  if (manifest.name !== spec.name) problems.push(`name is ${manifest.name}, expected ${spec.name}`);
  if (manifest.version !== version)
    problems.push(`version is ${manifest.version}, expected ${version}`);
  if (JSON.stringify(manifest.os) !== JSON.stringify([spec.os]))
    problems.push(`os is ${JSON.stringify(manifest.os)}`);
  if (JSON.stringify(manifest.cpu) !== JSON.stringify([spec.cpu]))
    problems.push(`cpu is ${JSON.stringify(manifest.cpu)}`);
  if (manifest.main !== 'mdx-formatter-napi.node') problems.push(`main is ${manifest.main}`);
  if (hasWorkspaceProtocol(manifest)) problems.push('packed package.json contains workspace:');
  const files = [...entries].sort();
  if (
    JSON.stringify(files) !==
    JSON.stringify(['package/mdx-formatter-napi.node', 'package/package.json'])
  )
    problems.push(`tarball contains ${files.join(', ')}`);
  const detected = binaryFormat(binary);
  if (!detected) problems.push('binary header is not a recognised native module');
  else if (detected.format !== spec.format || detected.arch !== spec.cpu)
    problems.push(
      `binary is ${detected.format}/${detected.arch}, expected ${spec.format}/${spec.cpu}`,
    );
  return problems;
}

/** Problems with the packed WASM package (empty list = OK). */
export function checkWasmPackage(manifest, entries, version) {
  const problems = [];
  if (manifest.name !== WASM.name) problems.push(`name is ${manifest.name}`);
  if (manifest.version !== version)
    problems.push(`version is ${manifest.version}, expected ${version}`);
  if (manifest.type !== 'module') problems.push(`type is ${manifest.type}`);
  if (manifest.main !== 'mdx_formatter_wasm.js') problems.push(`main is ${manifest.main}`);
  if (manifest.types !== 'mdx_formatter_wasm.d.ts') problems.push(`types is ${manifest.types}`);
  if (manifest.license !== 'MIT') problems.push(`license is ${manifest.license}`);
  // npm refuses provenance when this does not name the building repository.
  if (manifest.repository?.url !== 'git+https://github.com/Takazudo/mdx-formatter.git')
    problems.push(`repository is ${manifest.repository?.url}`);
  const expected = ['LICENSE', 'README.md', 'package.json', ...WASM.files]
    .map((f) => `package/${f}`)
    .sort();
  const files = [...entries].sort();
  if (JSON.stringify(files) !== JSON.stringify(expected))
    problems.push(`tarball contains ${files.join(', ')}`);
  return problems;
}

function run(cmd, args, opts = {}) {
  return execFileSync(cmd, args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
    ...opts,
  });
}

export function readTarball(file) {
  const entries = run('tar', ['-tzf', file]).split('\n').filter(Boolean);
  const manifest = JSON.parse(run('tar', ['-xzOf', file, 'package/package.json']));
  const binary = entries.includes('package/mdx-formatter-napi.node')
    ? execFileSync('tar', ['-xzOf', file, 'package/mdx-formatter-napi.node'], {
        maxBuffer: 256 * 1024 * 1024,
      })
    : null;
  return { entries, manifest, binary };
}

function packInto(cwd, out, tool) {
  const before = new Set(readdirSync(out));
  run(tool, ['pack', '--pack-destination', out], { cwd, stdio: ['ignore', 'ignore', 'inherit'] });
  const created = readdirSync(out).filter((f) => f.endsWith('.tgz') && !before.has(f));
  if (created.length !== 1)
    throw new Error(`${tool} pack in ${cwd} produced ${created.length} tarballs`);
  return join(out, created[0]);
}

/**
 * Copy the built binaries into npm/*, pack those packages with npm and the root
 * with pnpm (which rewrites workspace:X.Y.Z to X.Y.Z), verify every tarball and
 * write release-manifest.json. The root build (tsc) and tests must already
 * have run against the shipped Linux binary.
 */
export function packRelease({
  version,
  sha,
  out,
  bindings,
  runId = null,
  runAttempt = null,
  root = '.',
}) {
  mkdirSync(out, { recursive: true });
  if (readdirSync(out).length) throw new Error(`${out} must be empty`);
  const problems = [];
  const entries = [];
  const linuxBinaries = {};
  const record = (name, file) =>
    entries.push({ name, file: file.split('/').pop(), integrity: integrityOf(readFileSync(file)) });
  for (const spec of NATIVES) {
    copyFileSync(join(bindings, spec.artifact), join(root, spec.dir, 'mdx-formatter-napi.node'));
    const file = packInto(resolve(root, spec.dir), resolve(out), 'npm');
    const t = readTarball(file);
    problems.push(
      ...checkNativePackage(spec, t.manifest, t.entries, t.binary, version).map(
        (p) => `${spec.name}: ${p}`,
      ),
    );
    if (spec.os === 'linux') linuxBinaries[spec.cpu] = t.binary;
    record(spec.name, file);
  }
  problems.push(...checkGlibc(linuxBinaries));

  for (const name of WASM.files)
    copyFileSync(join(bindings, WASM.artifact, name), join(root, WASM.dir, name));
  copyFileSync(join(root, 'LICENSE'), join(root, WASM.dir, 'LICENSE'));
  const wasmFile = packInto(resolve(root, WASM.dir), resolve(out), 'npm');
  const wasm = readTarball(wasmFile);
  problems.push(
    ...checkWasmPackage(wasm.manifest, wasm.entries, version).map((p) => `${WASM.name}: ${p}`),
  );
  record(WASM.name, wasmFile);

  const rootFile = packInto(resolve(root), resolve(out), 'pnpm');
  const t = readTarball(rootFile);
  problems.push(
    ...checkRootPackage(t.manifest, t.entries, version).map((p) => `${ROOT_PACKAGE}: ${p}`),
  );
  record(ROOT_PACKAGE, rootFile);
  if (problems.length)
    throw new Error(`Packed tarballs failed verification:\n- ${problems.join('\n- ')}`);
  const manifest = { version, sha, runId, runAttempt, packages: entries };
  writeFileSync(join(out, MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

/** Load the manifest and prove each tarball on disk still has its recorded integrity. */
export function loadVerifiedManifest(dir, { version, sha }) {
  const manifest = JSON.parse(readFileSync(join(dir, MANIFEST_FILE), 'utf8'));
  if (manifest.version !== version)
    throw new Error(`manifest version ${manifest.version} != ${version}`);
  if (manifest.sha !== sha) throw new Error(`manifest sha ${manifest.sha} != ${sha}`);
  const names = manifest.packages.map((p) => p.name);
  if (JSON.stringify(names) !== JSON.stringify(publishOrder))
    throw new Error(
      `manifest packages are ${names.join(', ')}; expected ${publishOrder.join(', ')}`,
    );
  for (const entry of manifest.packages) {
    const actual = integrityOf(readFileSync(join(dir, entry.file)));
    if (actual !== entry.integrity)
      throw new Error(`${entry.file}: integrity ${actual} != manifest ${entry.integrity}`);
  }
  return manifest;
}

const SAMPLE = '# Title\nText\n- a\n- b\n';

/**
 * Install the packed root tarball (runtime deps from npm, optional deps
 * omitted), unpack this machine's packed platform tarball beside it, and run
 * the library and CLI from that install. Then format the same text with the
 * packed WASM package. Exercises the bytes that will ship.
 */
export function smokeTestPacked(dir, manifest) {
  const entryOf = (name) => manifest.packages.find((p) => p.name === name);
  const rootEntry = entryOf(ROOT_PACKAGE);
  const host = NATIVES.find((n) => n.os === process.platform && n.cpu === process.arch);
  if (!host) throw new Error(`no platform package for ${process.platform}-${process.arch}`);
  const native = entryOf(host.name);
  const work = mkdtempSync(join(tmpdir(), 'mdx-formatter-smoke-'));
  writeFileSync(
    join(work, 'package.json'),
    JSON.stringify({ name: 'smoke', private: true, type: 'module' }),
  );
  run(
    'npm',
    [
      'install',
      '--omit=optional',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      resolve(dir, rootEntry.file),
    ],
    {
      cwd: work,
      stdio: ['ignore', 'ignore', 'inherit'],
    },
  );
  const target = join(work, 'node_modules', host.name);
  mkdirSync(target, { recursive: true });
  run('tar', ['-xzf', resolve(dir, native.file), '-C', target, '--strip-components=1']);
  const installed = JSON.parse(
    readFileSync(join(work, 'node_modules/@takazudo/mdx-formatter/package.json'), 'utf8'),
  );
  if (installed.version !== manifest.version)
    throw new Error(`installed version ${installed.version}`);
  writeFileSync(join(work, 'input.md'), SAMPLE);
  const formatted = run(
    'node',
    [
      '--input-type=module',
      '-e',
      `import { format } from '${ROOT_PACKAGE}'; process.stdout.write(await format(${JSON.stringify(SAMPLE)}));`,
    ],
    { cwd: work },
  );
  if (!formatted.startsWith('# Title\n\nText'))
    throw new Error(`unexpected format() output: ${JSON.stringify(formatted)}`);
  run('node', ['node_modules/@takazudo/mdx-formatter/dist/cli.js', '--write', 'input.md'], {
    cwd: work,
  });
  run('node', ['node_modules/@takazudo/mdx-formatter/dist/cli.js', '--check', 'input.md'], {
    cwd: work,
  });
  if (readFileSync(join(work, 'input.md'), 'utf8') !== formatted)
    throw new Error('CLI output differs from format()');
  if (smokeTestWasm(resolve(dir, entryOf(WASM.name).file)) !== formatted)
    throw new Error('WASM output differs from the native output');
  return { work, formatted, native: host.name };
}

/** Install the packed WASM package alone, format the sample and check that bad settings throw. */
function smokeTestWasm(tarball) {
  const work = mkdtempSync(join(tmpdir(), 'mdx-formatter-wasm-smoke-'));
  writeFileSync(
    join(work, 'package.json'),
    JSON.stringify({ name: 'smoke', private: true, type: 'module' }),
  );
  run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', tarball], {
    cwd: work,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  writeFileSync(
    join(work, 'smoke.js'),
    `import { readFileSync } from 'node:fs';
import init, { format, format_with_defaults } from '${WASM.name}';
await init({
  module_or_path: readFileSync(
    new URL('mdx_formatter_wasm_bg.wasm', import.meta.resolve('${WASM.name}')),
  ),
});
for (const settings of ['{', '{"formatMultiLineJsx": 1}']) {
  let threw = false;
  try {
    format('text', settings);
  } catch {
    threw = true;
  }
  if (!threw) throw new Error(\`format() accepted the settings \${settings}\`);
}
const sample = ${JSON.stringify(SAMPLE)};
const formatted = format_with_defaults(sample);
if (format(sample, '{}') !== formatted) throw new Error('format() differs with empty settings');
process.stdout.write(formatted);
`,
  );
  return run('node', ['smoke.js'], { cwd: work });
}
