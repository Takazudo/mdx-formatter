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
      if (existsSync(target)) assert(lstatSync(target).isFile(), target);
      else writeFileSync(target, content, { flag: 'wx' });
      if (readFileSync(target, 'utf8') !== content) writeFileSync(target, content);
    }
    assert(lstatSync(target).isFile(), target);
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
      const declared = readFileSync(entry, 'utf8')
        .split(/^---\s*$/m)[1]
        ?.match(/^name:\s*['"]?([^'"\s#]+)/m)?.[1];
      if ([...names, alias].includes(declared))
        assert(client !== '.codex' && declared === folder, entry);
    }
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  check('.', process.argv.includes('--write'));
