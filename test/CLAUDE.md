# test/ — Test Suite

- Vitest runs with `globals: true`; do not import `describe` / `it` / `expect`
- The tests run through the native module. Run `pnpm build:rust` after changing `crates/`
- Component-name options are empty by default, so pass `{ settings: testSettings }` from `test-helpers.ts` when testing component-specific behaviour
- Files in `fixtures/` and `snapshots/` must stay byte for byte as they are; never run a formatter over them
