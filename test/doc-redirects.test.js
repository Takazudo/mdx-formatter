import { describe, expect, it } from 'vitest';
import { getLegacyRedirect } from '../worker/index.js';

describe('legacy documentation redirects', () => {
  it.each([
    ['https://takazudomodular.com/pj/mdx-formatter', 'https://mdx-formatter.zudolab.dev/'],
    ['https://takazudomodular.com/pj/mdx-formatter/', 'https://mdx-formatter.zudolab.dev/'],
    [
      'https://takazudomodular.com/pj/mdx-formatter/docs/overview?lang=en',
      'https://mdx-formatter.zudolab.dev/docs/overview?lang=en',
    ],
  ])('redirects the old path on the parent site: %s', (from, to) => {
    expect(getLegacyRedirect(from)).toBe(to);
  });

  it.each([
    ['https://mdx-formatter.takazudomodular.com/', 'https://mdx-formatter.zudolab.dev/'],
    [
      'https://mdx-formatter.takazudomodular.com/ja/docs/options/?a=1&b=2',
      'https://mdx-formatter.zudolab.dev/ja/docs/options/?a=1&b=2',
    ],
    [
      'https://mdx-formatter.takazudomodular.com/pj/mdx-formatter/docs/options',
      'https://mdx-formatter.zudolab.dev/docs/options',
    ],
  ])('redirects every path on the old domain: %s', (from, to) => {
    expect(getLegacyRedirect(from)).toBe(to);
  });

  it('redirects the legacy path on the current domain', () => {
    expect(
      getLegacyRedirect('https://mdx-formatter.zudolab.dev/pj/mdx-formatter/docs/options'),
    ).toBe('https://mdx-formatter.zudolab.dev/docs/options');
  });

  it.each([
    'https://mdx-formatter.takazudomodular.com//example.com/docs',
    'https://takazudomodular.com/pj/mdx-formatter//example.com/docs',
  ])('never redirects to another host: %s', (from) => {
    expect(new URL(getLegacyRedirect(from)).origin).toBe('https://mdx-formatter.zudolab.dev');
  });

  it('serves the current domain and unrelated hosts without a redirect', () => {
    expect(getLegacyRedirect('https://mdx-formatter.zudolab.dev/docs/options')).toBeNull();
    expect(getLegacyRedirect('https://pr-1-mdx-formatter.example.workers.dev/docs')).toBeNull();
    expect(getLegacyRedirect('https://takazudomodular.com/pj/other/')).toBeNull();
    expect(getLegacyRedirect('https://example.com/pj/mdx-formatter/')).toBeNull();
  });
});
