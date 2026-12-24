// The packages of one release. Every release and sync script reads this list.
export const ROOT_PACKAGE = '@takazudo/mdx-formatter';

/** Platform packages: the root's optionalDependencies, one native binary each. */
export const NATIVES = [
  {
    dir: 'npm/darwin-arm64',
    name: '@takazudo/mdx-formatter-darwin-arm64',
    os: 'darwin',
    cpu: 'arm64',
    artifact: 'bindings-aarch64-apple-darwin/mdx-formatter-napi.darwin-arm64.node',
    format: 'macho',
  },
  {
    dir: 'npm/darwin-x64',
    name: '@takazudo/mdx-formatter-darwin-x64',
    os: 'darwin',
    cpu: 'x64',
    artifact: 'bindings-x86_64-apple-darwin/mdx-formatter-napi.darwin-x64.node',
    format: 'macho',
  },
  {
    dir: 'npm/linux-arm64-gnu',
    name: '@takazudo/mdx-formatter-linux-arm64-gnu',
    os: 'linux',
    cpu: 'arm64',
    artifact: 'bindings-aarch64-unknown-linux-gnu/mdx-formatter-napi.linux-arm64-gnu.node',
    format: 'elf',
  },
  {
    dir: 'npm/linux-x64-gnu',
    name: '@takazudo/mdx-formatter-linux-x64-gnu',
    os: 'linux',
    cpu: 'x64',
    artifact: 'bindings-x86_64-unknown-linux-gnu/mdx-formatter-napi.linux-x64-gnu.node',
    format: 'elf',
  },
  {
    dir: 'npm/win32-x64-msvc',
    name: '@takazudo/mdx-formatter-win32-x64-msvc',
    os: 'win32',
    cpu: 'x64',
    artifact: 'bindings-x86_64-pc-windows-msvc/mdx-formatter-napi.win32-x64-msvc.node',
    format: 'pe',
  },
];

/** Browser build. Users install it directly, so the root must not depend on it. */
export const WASM = {
  dir: 'npm/wasm',
  name: '@takazudo/mdx-formatter-wasm',
  artifact: 'bindings-wasm32-unknown-unknown',
  files: [
    'mdx_formatter_wasm.js',
    'mdx_formatter_wasm.d.ts',
    'mdx_formatter_wasm_bg.wasm',
    'mdx_formatter_wasm_bg.wasm.d.ts',
  ],
};

/** Everything that carries the root version, root first. */
export const packages = [ROOT_PACKAGE, ...NATIVES.map((n) => n.name), WASM.name];

/** Upload order. The root comes last, so its dependencies exist when it appears. */
export const publishOrder = [...packages.slice(1), ROOT_PACKAGE];
