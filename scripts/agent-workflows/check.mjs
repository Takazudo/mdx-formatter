import {
  readdirSync,
  readFileSync,
  writeFileSync,
  lstatSync,
  mkdirSync,
  existsSync,
} from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let yaml;
try {
  yaml = require('js-yaml');
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error;
}

function declaredName(text) {
  const header = text.match(/^\uFEFF?---[ \t]*\r?\n([\s\S]*?)^---[ \t]*\r?$/m)?.[1];
  assert(header, 'Missing skill frontmatter');
  if (yaml) {
    const name = yaml.load(header)?.name;
    assert(typeof name === 'string' && name.trim(), 'Missing skill name');
    return name.trim();
  }
  // Before frozen install accept only the simple project format. Complex
  // registrations require the repository parser, never a guessed name.
  const fields = header
    .trimEnd()
    .split(/\r?\n/)
    .filter((line) => !line.startsWith(' '));
  assert(
    fields.every((line) => /^[a-z-]+:/.test(line)) &&
      fields.filter((line) => line.startsWith('name:')).length === 1,
  );
  const name = fields[0].match(/^name: ([a-z0-9-]+)$/)?.[1];
  assert(name, 'Install pinned dependencies to check complex frontmatter');
  return name;
}

function ordinary(target) {
  const stat = lstatSync(target);
  assert(stat.isFile() && stat.nlink === 1, target);
}
export const names = [
  'l-release',
  'l-release-audit',
  'l-release-recover',
  'l-zudo-bump',
  'l-deps-bump',
];
export const scopes = ['.', 'crates', 'doc', 'src', 'test'];
const alias = 'l-make-release';
export function check(root = '.', write = false) {
  function file(path, content) {
    let dir = root;
    for (const part of path.split('/').slice(0, -1)) {
      dir = join(dir, part);
      if (content && write && !existsSync(dir)) mkdirSync(dir);
      assert(lstatSync(dir).isDirectory(), dir);
    }
    const target = join(root, path);
    if (content && write) {
      if (existsSync(target)) ordinary(target);
      else writeFileSync(target, content, { flag: 'wx' });
      if (readFileSync(target, 'utf8') !== content) writeFileSync(target, content);
    }
    ordinary(target);
    const text = readFileSync(target, 'utf8');
    if (content) assert.equal(text, content, target);
    return text;
  }
  for (const scope of scopes) {
    file(scope + '/CLAUDE.md', '@AGENTS.md\n');
    const body = file(scope + '/AGENTS.md');
    assert(body.startsWith('# ') && !/^@.*\.md/m.test(body), scope);
  }
  for (const name of [...names, alias]) {
    const canonical = '.agents/skills/' + (name === alias ? 'l-release' : name) + '/SKILL.md';
    const body = file(canonical);
    assert(
      body.startsWith('---\nname: ' + (name === alias ? 'l-release' : name) + '\ndescription: ') &&
        !body.includes('Read ../../../.agents/'),
      canonical,
    );
    assert(!lstatSync(join(root, '.codex/skills', name), { throwIfNoEntry: false }), name);
    const description = body.split('\n')[2];
    const entry = [
      '---',
      'name: ' + name,
      description,
      ...(name === 'l-release-audit' ? [] : ['disable-model-invocation: true']),
      '---',
      '',
      'Read ../../../' + canonical + ' (repository root ' + canonical + ').',
      'Stop if missing. Forward every argument unchanged, including flags and quoting.',
      '',
      '$ARGUMENTS',
      '',
    ].join('\n');
    for (const client of name === alias ? ['.claude', '.grok', '.agents'] : ['.claude', '.grok'])
      file(client + '/skills/' + name + '/SKILL.md', entry);
  }
  for (const client of ['.agents', '.claude', '.grok', '.codex']) {
    const base = join(root, client, 'skills');
    if (!existsSync(base)) continue;
    for (const folder of readdirSync(base)) {
      const entry = join(base, folder, 'SKILL.md');
      if (!existsSync(entry)) continue;
      const declared = declaredName(readFileSync(entry, 'utf8'));
      if ([...names, alias].includes(declared))
        assert(client !== '.codex' && declared === folder, entry);
    }
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  check('.', process.argv.includes('--write'));
