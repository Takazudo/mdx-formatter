import { describe, it, expect, afterEach } from 'vitest';
import { writeFileSync, unlinkSync, existsSync } from 'fs';
import { resolve } from 'path';
import { loadExcludePatterns, loadConfig, loadFullConfig } from '../src/load-config.js';
import { formatterSettings } from '../src/settings.js';

describe('loadExcludePatterns', () => {
  const tempConfigPath = resolve('__test-config.json');

  afterEach(() => {
    if (existsSync(tempConfigPath)) {
      unlinkSync(tempConfigPath);
    }
  });

  it('should reject an explicit config path that does not exist', () => {
    const missing = '/nonexistent/path/.mdx-formatter.json';
    expect(() => loadExcludePatterns(missing)).toThrow(`Cannot read config file '${missing}'`);
  });

  it('should return exclude patterns from config file', () => {
    const config = {
      exclude: ['doc/docs/claude/**', 'generated/**/*.md'],
      formatMultiLineJsx: { enabled: true },
    };
    writeFileSync(tempConfigPath, JSON.stringify(config));
    const result = loadExcludePatterns(tempConfigPath);
    expect(result).toEqual(['doc/docs/claude/**', 'generated/**/*.md']);
  });

  it('should return empty array when config has no exclude key', () => {
    const config = {
      formatMultiLineJsx: { enabled: true },
    };
    writeFileSync(tempConfigPath, JSON.stringify(config));
    const result = loadExcludePatterns(tempConfigPath);
    expect(result).toEqual([]);
  });

  it('should return empty array when exclude is not an array', () => {
    const config = {
      exclude: 'not-an-array',
    };
    writeFileSync(tempConfigPath, JSON.stringify(config));
    const result = loadExcludePatterns(tempConfigPath);
    expect(result).toEqual([]);
  });

  it('should filter out non-string values from exclude array', () => {
    const config = {
      exclude: ['valid/**', 123, null, 'also-valid/**'],
    };
    writeFileSync(tempConfigPath, JSON.stringify(config));
    const result = loadExcludePatterns(tempConfigPath);
    expect(result).toEqual(['valid/**', 'also-valid/**']);
  });
});

describe('loadConfig', () => {
  const tempConfigPath = resolve('__test-config.json');

  afterEach(() => {
    if (existsSync(tempConfigPath)) {
      unlinkSync(tempConfigPath);
    }
  });

  it('should not include exclude in formatter settings', () => {
    const config = {
      exclude: ['generated/**'],
      formatMultiLineJsx: { ignoreComponents: ['CodeBlock'] },
    };
    writeFileSync(tempConfigPath, JSON.stringify(config));
    const settings = loadConfig({ config: tempConfigPath });
    expect(settings).not.toHaveProperty('exclude');
    expect(settings.formatMultiLineJsx.ignoreComponents).toEqual(['CodeBlock']);
  });
});

describe('loadFullConfig', () => {
  const tempConfigPath = resolve('__test-config.json');

  afterEach(() => {
    if (existsSync(tempConfigPath)) {
      unlinkSync(tempConfigPath);
    }
  });

  it('should return both settings and exclude patterns from a single read', () => {
    const config = {
      exclude: ['generated/**', 'tmp/**'],
      formatMultiLineJsx: { ignoreComponents: ['CodeBlock'] },
    };
    writeFileSync(tempConfigPath, JSON.stringify(config));
    const { settings, excludePatterns } = loadFullConfig({ config: tempConfigPath });
    expect(settings).not.toHaveProperty('exclude');
    expect(settings.formatMultiLineJsx.ignoreComponents).toEqual(['CodeBlock']);
    expect(excludePatterns).toEqual(['generated/**', 'tmp/**']);
  });

  it('should return empty excludePatterns when config has no exclude key', () => {
    const config = {
      formatMultiLineJsx: { enabled: true },
    };
    writeFileSync(tempConfigPath, JSON.stringify(config));
    const { excludePatterns } = loadFullConfig({ config: tempConfigPath });
    expect(excludePatterns).toEqual([]);
  });

  const warningsFor = (config: unknown): string[] => {
    writeFileSync(tempConfigPath, JSON.stringify(config));
    return loadFullConfig({ config: tempConfigPath }).warnings;
  };

  it('warns once per unknown key and names it', () => {
    const warnings = warningsFor({
      formatMultiLineJxs: { enabled: false },
      formatMultiLineJsx: { indentSzie: 4 },
      formatHtmlBlocksInMdx: { formatterConfig: { tabWdith: 4 } },
    });

    expect(warnings).toHaveLength(3);
    expect(warnings[0]).toContain('"formatMultiLineJxs"');
    expect(warnings[1]).toContain('"formatMultiLineJsx.indentSzie"');
    expect(warnings[2]).toContain('"formatHtmlBlocksInMdx.formatterConfig.tabWdith"');
  });

  it.each([
    'tighten-list-continuations',
    'tighten-list-item-spacing',
    'recover-escaped-code-in-lists',
    'recover-escaped-tables-in-lists',
    'recover-escaped-paragraphs-in-lists',
  ])('warns about an invalid value of %s', (key) => {
    const warnings = warningsFor({ [key]: 'on' });

    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain(`invalid value "on" for "${key}"`);
    expect(warningsFor({ [key]: 'aggressive' })).toEqual([]);
  });

  it('accepts every documented key without warnings', () => {
    const warnings = warningsFor({
      $schema: './schema.json',
      exclude: [],
      ...formatterSettings,
      formatMultiLineJsx: { indentType: 'space' },
      indentJsxContent: { indentType: 'space' },
      'recover-escaped-code-in-lists': 'safe',
      'recover-escaped-paragraphs-in-lists': 'heuristic',
    });

    expect(warnings).toEqual([]);
  });
});
