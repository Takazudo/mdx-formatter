import { describe, expect, it } from 'vitest';
import { NATIVES } from '../scripts/release/package-list.mjs';
import { loadNativeModule } from '../src/rust-formatter.js';

describe('loadNativeModule errors', () => {
  const failWith = (error: Error) => () => {
    throw error;
  };

  it('names the platform, the package and the original cause when loading fails', () => {
    const cause = new Error('invalid ELF header\nmore detail');
    let error: Error | undefined;
    try {
      loadNativeModule(failWith(cause), 'linux-x64', () => false);
    } catch (caught) {
      error = caught as Error;
    }

    expect(error?.message).toContain('for linux-x64: invalid ELF header');
    expect(error?.message).toContain('@takazudo/mdx-formatter-linux-x64-gnu');
    expect(error?.message).toContain('optional dependencies');
    expect(error?.message).toContain('darwin-arm64, darwin-x64, linux-arm64, linux-x64, win32-x64');
    expect(error?.cause).toBe(cause);
  });

  it('says that an unsupported platform is unsupported', () => {
    expect(() => loadNativeModule(failWith(new Error('nope')), 'linux-arm')).toThrow(
      'no native module for linux-arm. Supported platforms: darwin-arm64',
    );
  });

  it.each(NATIVES)('loads $name on its platform', ({ name, os, cpu }) => {
    const native = { format: () => '' };
    const loaded: string[] = [];
    const load = (id: string) => {
      loaded.push(id);
      if (id.startsWith('.')) throw new Error('no local build');
      return native;
    };

    expect(loadNativeModule(load, `${os}-${cpu}`)).toBe(native);
    expect(loaded.at(-1)).toBe(name);
  });

  it.each(['linux-arm64', 'linux-x64'])('says that musl is unsupported on %s', (target) => {
    expect(() => loadNativeModule(failWith(new Error('nope')), target, () => true)).toThrow(
      `no native module for ${target} with musl. Supported platforms: darwin-arm64`,
    );
  });
});
