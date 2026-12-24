# @takazudo/mdx-formatter

Markdown/MDX formatter: a Rust engine (`crates/`) behind a thin TypeScript package (`src/`), published to npm as ESM only. The doc site is in `doc/`.

- **All formatting logic belongs in `crates/`.** `src/` has no fallback engine. After changing Rust code run `pnpm build:rust`; otherwise `pnpm test` runs against the old native module
- **Never damage a user's file.** When a rule cannot be sure of its result, leave the text as written
- **pnpm settings** live in `pnpm-workspace.yaml`, not `.npmrc`. `mise.toml` pins Node.js and pnpm; keep `packageManager` in step with it
- The published package supports Node.js 22.12, but the doc site needs a much newer Node.js (see `doc/CLAUDE.md`)

## Conventions

- **Commits**: start with a scope prefix
  - `[formatter] ` - formatter (src/, crates/, test/, build, CLI)
  - `[doc] ` - documentation site (doc/)
  - `[claude] ` - Claude Code files (.claude/, CLAUDE.md)
  - `[misc] ` - other things (CI, dependencies, config)
- **Imports**: always use the `.js` extension in TypeScript imports (ESM with Node16 resolution)
- **Unused vars**: prefix with `_`
- **Docs**: do not describe internals that the code shows. Write what users need, and the background and reasons the code cannot show. The same goes for CLAUDE.md files: rules and traps only, no counts, lists or history

## Publishing

- Use `/l-make-release` for ALL releases. Never run `npm publish` or `pnpm publish` locally, and never push a release tag by hand from Claude Code Cloud
- Authentication is npm trusted publishing (OIDC) only. Never add an npm token or a PAT
- Stable releases only. `latest` and `next` point to the same version; never delete the `next` tag
- Every released package is listed in `scripts/release/package-list.mjs`; `src/rust-formatter.ts`, `package.json` and the `release.yml` build matrix must match it
- The root package must be packed with `pnpm pack`, which turns the `workspace:` specifiers into exact versions
- Background and recovery: `scripts/release/README.md`
