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

  it.each([['not-an-array'], [['valid/**', 123]]])('should reject exclude: %j', (exclude) => {
    writeFileSync(tempConfigPath, JSON.stringify({ exclude }));
    expect(() => loadExcludePatterns(tempConfigPath)).toThrow(
      `invalid value for "exclude": expected an array of strings, found ${JSON.stringify(exclude)}`,
    );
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
      'recover-escaped-code-in-lists': 'safe',
      'recover-escaped-paragraphs-in-lists': 'heuristic',
    });

    expect(warnings).toEqual([]);
  });

  it('warns once per removed option, whatever its value, and ignores it', () => {
    const removed = {
      autoDetectIndent: { enabled: true, fallbackIndentSize: 4 },
      preserveAdmonitions: false,
      formatMultiLineJsx: { indentType: 'tab' },
      indentJsxContent: { indentType: 1 },
      formatHtmlBlocksInMdx: { formatterConfig: { parser: 'mdx', useTabs: true } },
      formatYamlFrontmatter: { lineWidth: 80, noCompatMode: false },
    };

    const warnings = warningsFor(removed);

    expect(warnings).toHaveLength(8);
    for (const warning of warnings) expect(warning).toContain('was removed in 2.0.0');
    expect(warnings[0]).toContain('"autoDetectIndent"');
    expect(warnings[5]).toContain('"formatHtmlBlocksInMdx.formatterConfig.useTabs"');
  });

  it.each([
    [{ formatMultiLineJsx: false }, '"formatMultiLineJsx": expected an object, found false; write'],
    [{ errorHandling: true }, '"errorHandling": expected an object, found true'],
    [{ formatMultiLineJsx: null }, '"formatMultiLineJsx": expected an object, found null'],
    [
      { formatMultiLineJsx: { indentSize: '4' } },
      '"formatMultiLineJsx.indentSize": expected a non-negative integer, found "4"',
    ],
    [
      { formatHtmlBlocksInMdx: { formatterConfig: { tabWidth: 1.5 } } },
      '"formatHtmlBlocksInMdx.formatterConfig.tabWidth": expected a non-negative integer, found 1.5',
    ],
    [
      { addEmptyLinesInBlockJsx: { blockComponents: 'Note' } },
      '"addEmptyLinesInBlockJsx.blockComponents": expected an array of strings, found "Note"',
    ],
    [
      { formatYamlFrontmatter: { quotingType: 1 } },
      '"formatYamlFrontmatter.quotingType": expected a string, found 1',
    ],
    [
      { expandSingleLineJsx: { enabled: 'yes' } },
      '"expandSingleLineJsx.enabled": expected a boolean, found "yes"',
    ],
  ])('rejects %j from a file and from the API', (config, message) => {
    writeFileSync(tempConfigPath, JSON.stringify(config));

    expect(() => loadFullConfig({ config: tempConfigPath })).toThrow(
      `Invalid config in '${tempConfigPath}': invalid value for ${message}`,
    );
    expect(() => loadFullConfig({ settings: config as never })).toThrow(
      `Invalid config in the "settings" argument: invalid value for ${message}`,
    );
  });

  it('treats undefined in API settings as not set', () => {
    const { settings } = loadFullConfig({
      settings: { formatMultiLineJsx: { indentSize: undefined }, errorHandling: undefined },
    });
    expect(settings.formatMultiLineJsx.enabled).toBe(true);
  });
});
