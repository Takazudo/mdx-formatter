import { describe, expect, it } from 'vitest';
import { loadNativeModule } from '../src/rust-formatter.js';

describe('loadNativeModule errors', () => {
  const failWith = (error: Error) => () => {
    throw error;
  };

  it('names the platform, the package and the original cause when loading fails', () => {
    const cause = new Error('invalid ELF header\nmore detail');
    let error: Error | undefined;
    try {
      loadNativeModule(failWith(cause), 'linux-x64');
    } catch (caught) {
      error = caught as Error;
    }

    expect(error?.message).toContain('for linux-x64: invalid ELF header');
    expect(error?.message).toContain('@takazudo/mdx-formatter-linux-x64-gnu');
    expect(error?.message).toContain('optional dependencies');
    expect(error?.message).toContain('darwin-arm64, darwin-x64, linux-x64, win32-x64');
    expect(error?.cause).toBe(cause);
  });

  it('says that an unsupported platform is unsupported', () => {
    expect(() => loadNativeModule(failWith(new Error('nope')), 'linux-arm64')).toThrow(
      'no native module for linux-arm64. Supported platforms: darwin-arm64',
    );
  });
});
