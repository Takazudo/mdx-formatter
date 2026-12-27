# @takazudo/mdx-formatter

Markdown/MDX formatter: a Rust engine (`crates/`) behind a thin TypeScript package (`src/`), published to npm as ESM only. The doc site is in `doc/`.

- **All formatting logic belongs in `crates/`.** `src/` has no fallback engine. After changing Rust code run `pnpm build:rust`; otherwise `pnpm test` runs against the old native module
- **Never damage a user's file.** When a rule cannot be sure of its result, leave the text as written
- **pnpm settings** live in `pnpm-workspace.yaml`, not `.npmrc`. `mise.toml` pins Node.js and pnpm; keep `packageManager` in step with it
- The published package supports Node.js 22.12, but the doc site needs a much newer Node.js (see `doc/AGENTS.md`)

## Conventions

- **Commits**: start with a scope prefix
  - `[formatter] ` - formatter (src/, crates/, test/, build, CLI)
  - `[doc] ` - documentation site (doc/)
  - `[claude] ` - Claude Code files (.claude/, CLAUDE.md)
  - `[misc] ` - other things (CI, dependencies, config)
- **Imports**: always use the `.js` extension in TypeScript imports (ESM with Node16 resolution)
- **Unused vars**: prefix with `_`
- **Docs**: do not describe internals that the code shows. Write what users need, and the background and reasons the code cannot show. The same goes for AGENTS.md files: rules and traps only, no counts, lists or history

## Publishing

- Use `/l-release` for ALL releases. Never run `npm publish` or `pnpm publish` locally, and never push a release tag by hand from Claude Code Cloud
- Authentication is npm trusted publishing (OIDC) only. Never add an npm token or a PAT
- Stable releases only. `latest` and `next` point to the same version; never delete the `next` tag
- Every released package is listed in `scripts/release/package-list.mjs`; `src/rust-formatter.ts`, `package.json` and the `release.yml` build matrix must match it
- The root package must be packed with `pnpm pack`, which turns the `workspace:` specifiers into exact versions
- Background and recovery: `scripts/release/README.md`

## Working agreements

Read this file and each more specific AGENTS.md along the edited path in order. Clients loading both instruction formats should apply each scope once. Keep independent Claude tools in .claude/skills. Codex and Grok Build Agents Window use .agents directly. Open `.agents/skills/<name>/SKILL.md` from the root if discovery is unavailable. Invoke mutations explicitly.

- `l-release` (legacy `l-make-release`), `l-release-audit` (read only), `l-release-recover` follow scripts/release/README.md.
- `l-zudo-bump` and `l-deps-bump` plan dependency changes without authorizing delivery. Keep the 24-hour gate except for @takazudo/* and preserve the separate undici-types trust exception.
- After cutover, feature, docs, dependency and sync PRs target develop. Only reviewed releases and authorized production fixes target main. Before develop exists the migration targets main. Main pushes deploy the site. Package delivery needs separate authorization.
- Use mise pins, `pnpm install --frozen-lockfile`, `pnpm b4push`, `pnpm format:check`, `cargo test`, `node scripts/agent-workflows/check.mjs` and `node --test scripts/agent-workflows/contract.test.mjs scripts/release/*.node-test.mjs`. Regenerate adapters with the checker’s `--write` flag. Keep agent files outside docs content and package allowlists.
