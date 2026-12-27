# src/ — TypeScript Wrapper

- Component-name arrays (`containerComponents`, `blockComponents`, `ignoreComponents`) ship empty on purpose; users fill them in their config
- The CLI loads the config once and calls `engine.ts` directly. The public API in `index.ts` merges the project config on every call. Do not call the public API from the CLI: it would read the default config again and mix it with `--config`
- Load the native module on first use, not at import, so that `--version` and `--help` work without it
- Options marked `@deprecated` in `types.ts` have no effect in the engine. Keep them until the next major version
- `browser.ts` must not import anything that needs Node.js
