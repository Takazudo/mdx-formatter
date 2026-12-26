# Changelog

All notable changes to `@takazudo/mdx-formatter` are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
Dated release entries mirror the per-version pages under
`doc/src/content/docs/changelog/`.

## [2.0.1] — 2026-12-26

### Changed

- Update the runtime dependency `glob` to `^15.0.15`.

### Other Changes

- **Docs site** — zfb 10.2.0 and zudo-doc 19.3.1.

## [2.0.0] — 2026-12-24

### Breaking

- **Node.js 22.12 or later is required.**
- **Options without any effect are removed** — delete `autoDetectIndent`, `preserveAdmonitions`, `formatMultiLineJsx.indentType`, `indentJsxContent.indentType`, `formatHtmlBlocksInMdx.formatterConfig.parser`, `formatHtmlBlocksInMdx.formatterConfig.useTabs`, `formatYamlFrontmatter.lineWidth` and `formatYamlFrontmatter.noCompatMode` from your config. The CLI warns about each one it finds.
- **A config value of the wrong type is now an error** — for example `"formatMultiLineJsx": false` or `"exclude": "drafts/**"`. Write `{ "enabled": false }` and `["drafts/**"]`.
- **Rust: the config file functions and the CLI crate are removed** — `load_config`, `load_full_config`, `load_full_config_from`, `load_exclude_patterns` and `FullConfig` are gone; use `from_public_json`, which now returns a `Result`, as does `from_partial_json`.

### Added

- **Linux on arm64** (glibc).
- **`@takazudo/mdx-formatter-wasm`** is released together with this package and has the same version.

### Fixed

- **Code blocks** keep their blank lines.
- **HTML blocks that contain code** are left as written, and code fences inside list items are recognized (#218).
- **Linux with musl** is reported as unsupported instead of asking to reinstall.

## [1.4.0] — 2026-12-24

### Changed

- **An unusable config is now an error** — a missing or unreadable `--config` file, broken JSON, or a config that is not an object used to fall back to the defaults silently. The CLI now exits 1 before touching any file, and the API throws. Unknown options print a warning.
- **`--config` uses only that file** — list-normalize options from `./.mdx-formatter.json` no longer leak in.
- **Files that are not valid UTF-8 are reported and left untouched** — `--write` used to replace the bytes it could not read.
- **Valid frontmatter is no longer "repaired"** — `title: My Post # Draft` contains a YAML comment and is left as written.

### Added

- **`--stdin`** — read stdin and write only the formatted text to stdout.

### Fixed

- **Process crash** on a JSX attribute value that ends in `&` plus letters or digits, such as `<Foo t="A&B" />`.
- **JSX attribute values** keep their entities and quotes.
- **Frontmatter data** is kept: empty collections, number spelling, quoted dates, comments, anchors and tags.
- **Line endings** of the file are kept.
- **Text next to a multi-line JSX element** is no longer deleted.
- **Missing native module** errors name the platform and the cause; `--version` and `--help` work without it.

### Deprecated

- Options without any effect are marked in the types. They are still accepted.

## [1.3.4] — 2026-12-23

Formatter behavior is unchanged from 1.3.3.

### Security

- **Patched Rust dependencies in the native binaries** — `serde_json` 1.0.157 fixes RUSTSEC-2026-0649, RUSTSEC-2026-0650 and RUSTSEC-2026-0659.

### Changed

- **Smaller runtime dependency set** — `js-yaml` is no longer installed with the package; the published code did not use it.

## [1.3.3] — 2026-12-21

Formatter behavior is unchanged from 1.3.2.

### Changed

- **Runtime dependency ranges** — `glob` moved to `^14.0.9`, `ignore` to `^7.0.18`, and `js-yaml` to `^4.3.3`.
- **Docs site upgrade** — the documentation site moved to zfb 10.0.1 / zudo-doc 19.1.1. Authored `.md` / `.mdx` pages are now checked with this repository's own formatter.

## [1.3.2] — 2026-12-18

Formatter behavior is unchanged from 1.3.1.

### Fixed

- **Playground can retry a failed WASM load** (issue [#188](https://github.com/Takazudo/mdx-formatter/issues/188)) — after a failed glue-module import, the next Format click retries with a fresh module specifier, so a transient network failure no longer needs a page reload.

### Changed

- **Docs site upgrade** — the documentation site moved to zfb 9.2.0 / zudo-doc 17.0.2 and builds on Node 26. The generated Claude Code resource pages now live under `/docs/claude/` (`/docs/claude/instructions/`, `/docs/claude/skills/`); the old `/docs/claude-md/` and `/docs/claude-skills/` URLs are gone.

## [1.3.1] — 2026-11-13

Formatter behavior is unchanged from 1.3.0.

### Changed

- **Releases are published through npm trusted publishing (OIDC) with provenance** — all five packages (the root package and the four platform binaries) are published by `release.yml` without an npm token, and a Cloud-safe release coordinator workflow tags the verified commit and starts the release.
- **Docs site upgrade** — the documentation site moved to zfb 6 / zudo-doc 11 with zudo-react and zudo-wind, builds on Node 24, and audits wind utilities in CI. The playground keeps an emptied number field editable.

## [1.3.0] — 2026-09-25

### Changed

- **CLI discovery now honors `.gitignore` by default** (issues [#140](https://github.com/Takazudo/mdx-formatter/issues/140) and [#123](https://github.com/Takazudo/mdx-formatter/issues/123)) — the Node CLI adds the `ignore` package as a runtime dependency and automatically skips files ignored by Git during glob discovery. Explicit paths still bypass config `exclude` and automatic `.gitignore` rules, while `--ignore` and `--ignore-path` remain active. This is a behavior change: if a workflow relied on glob discovery checking Git-ignored generated files, pass `--no-gitignore` to opt out and restore the previous behavior. Quote glob operands when you want ignore rules to apply; shell-expanded filenames are treated as explicit paths.
- **`tighten-list-continuations` heuristic: key:value paragraphs are now preserved** (issue #107) — this is a behavior change for all `"heuristic"` mode users. Any continuation paragraph whose first line matches the shape `identifier: value` (a word-character identifier followed by a colon, required whitespace, and a non-empty value) is no longer collapsed, even when it starts with a lowercase letter that would otherwise trigger the continuation signal. Example: a `priority: urgent` metadata paragraph following a task-list item now keeps its blank-line separator. Prose lines that share this shape — such as `Note: see below` — are preserved as a deliberate tradeoff. Bare `key:` (empty value) and URLs (`https://...`) do not match and continue to collapse. `"aggressive"` mode behavior is unchanged.

### Fixed

- **JSX self-closing corruption with template-literal props** (issue #109) — a self-closing MDX component whose attributes include a multi-line template-literal prop containing inner braces (e.g. ``html={`...<code>{x}</code>...`}``) was corrupted on `--write`: the `/>` was replaced with `>`, the prop block was duplicated, and a stray closing tag was appended. Root cause: the line-based `/>` / `>{` scanner inside `format_jsx_element` matched brace characters inside the template-literal string, mis-classifying the element as paired. Fixed by reading self-closing status directly from the AST node's source span rather than substring-scanning the reconstructed text. (No option semantics changed.)
- **Convergence divergence fail-safe** (issue #114) — when `run_convergence_loop` exhausted its iteration cap without reaching a fixpoint, it previously emitted the last (still-changing) iteration's output, which could corrupt files or cause `--check` and `--write` to disagree. The loop now returns the original input unchanged when it does not converge, so a formatter pass can never make a file worse than leaving it unformatted.

## [1.2.1] — 2026-04-23

### Fixed

- **List-item continuation blank injection** (upstream issue #66) — blank lines
  were injected between a list-item marker line and its continuation paragraph
  when a paragraph wrapped in the middle of a list item. Regression tests:
  `test/fixtures/regression-list-continuation-blank.md` (unordered) and
  `regression-list-continuation-blank-ordered.md` (ordered).
- **Fenced code block interior blank injection** (upstream issue #68) — blank
  lines were injected immediately inside the opening fence and immediately
  before the closing fence, including tilde fences (`~~~`) and nested
  4-backtick fences wrapping a triple-backtick block. Regression tests:
  `test/fixtures/regression-fenced-code-interior-blank.md`,
  `regression-fenced-code-tilde.md`,
  `regression-fenced-code-nested-4backtick.md`.
- Both bugs reproduced **with every rule disabled** — they lived in
  unconditional post-processing passes, not any user-configurable rule. The
  new regression suite pins a tight invariant: _"all rules off ⇒ byte-identical
  output for these repros."_

### Release-notes addendum — stale napi binary in v1.2.0

The underlying Rust fix shipped in the core engine back at commit `54f61a4`,
well before v1.2.0 was tagged. However, the prebuilt napi binary published to
npm as `@takazudo/mdx-formatter` v1.2.0 (and its `@takazudo/mdx-formatter-*`
platform sub-packages at `1.0.0`) was built from a checkout that predated that
commit. Consumers who upgraded to v1.2.0 therefore still observed both bugs
at runtime, even though `crates/` in the repo was already fixed.

**v1.2.1 republishes the napi binary** alongside the version bump so
downstream consumers actually pick up the fix. If you are a contributor
running tests against a local checkout, `pnpm build:rust` rebuilds the
napi `.node` artifact from the current source and is preferred over the
published platform package (see `src/rust-formatter.ts` loader order).

## [1.2.0] — 2026-04-23

### Added — List Normalize rule bundle (epic #80)

Five rules that clean up AI-authored list-item content. Exposed as flat
top-level kebab-case keys in the public config (not nested under a parent
object) so each rule can be opted in/out independently:

- **`tighten-list-continuations`** (`"off"` / `"heuristic"` (default) /
  `"aggressive"`) — Collapse the blank line between two paragraph children
  of a list item when heuristics show the second is a continuation of the
  first sentence (lowercase / backtick / opening-punctuation start).
  (sub-issue #82)
- **`tighten-list-item-spacing`** (`"off"` / `"heuristic"` (default) /
  `"aggressive"`) — Collapse a single blank line between adjacent sibling
  list items. `"heuristic"` fires only when every item in the list is
  `ParagraphsOnly`; `"aggressive"` drops that shape gate. Double-blank
  separators are preserved. (issue #90)
- **`recover-escaped-code-in-lists`** (`"off"` / `"safe"` (default) /
  `"aggressive"`) — Re-indent a fenced code block that escaped to column 0
  between two list items so CommonMark parses it as a child of the
  preceding item. `"safe"` fires only on numbered-list-restart signals;
  `"aggressive"` also recovers bullet-list escapes. (sub-issue #83)
- **`recover-escaped-tables-in-lists`** (`"off"` / `"safe"` (default) /
  `"aggressive"`) — Re-indent a GFM table that escaped to column 0 between
  two list items. Alignment colons in the separator row are preserved
  byte-for-byte. (sub-issue #84)
- **`recover-escaped-paragraphs-in-lists`** (`"off"` (default) /
  `"heuristic"` / `"aggressive"`) — Re-indent a paragraph that escaped to
  column 0 between two list items. Defaults to off because the heuristic
  has the highest false-positive risk of the five rules. (sub-issue #85)

All five rules apply recursively to nested sublists (sub-issue #86) and
share a common detection pass with oscillation guarding (sub-issue #81).

### Added — `--dry-run` CLI + `dryRunReport()` API (sub-issue #87)

- CLI `--dry-run` flag on both the TS CLI (`mdx-formatter`) and the
  standalone Rust CLI. Writes a per-rule change report to stderr
  (`<path>:<start>-<end> [<rule>]` with indented before/after snippets
  capped at 3 lines each). Leaves files byte-identical on disk, always
  exits 0, and conflicts with `--write` / `--check`.
- New `dryRunReport(content, options?)` library export, returning the
  same entries as a typed `DryRunReportEntry[]`.
- New Rust core `ReportSink` trait (`NullSink`, `VecSink`) and
  `format_with_sink` / `try_format_with_sink` entry points for consumers
  that want to capture rule activity programmatically.

### Added — Regression safety net (sub-issue #88)

- `test/fixtures/` — real-content input fixtures for each of the five
  rules, paired with an `.expected.md` baseline consumed by the
  integration tests in `test/formatter.test.ts`.
- `test/fixtures/baseline-loose-list-preserved.md` — the "formatter is
  innocent" assertion: loose-shape snippet from `local-llm-search-spike.mdx`
  round-trips byte-identically when all five list-normalize rules are
  `"off"`. Documents the pre-rule finding from the epic investigation.
- `test/snapshots/` — per-fixture default-settings output baselines.
  `test/snapshots.test.ts` re-runs the formatter and asserts
  byte-equality on every fixture + verifies a second pass is idempotent.
  Regenerate with `npx tsx scripts/gen-fixture-outputs.ts` when a rule
  change is intentional.

### Fixed — napi / wasm settings path dropped list-normalize keys

`crates/mdx-formatter-napi` and `crates/mdx-formatter-wasm` called
`FormatterSettings::from_partial_json` directly, which silently dropped
the five list-normalize top-level kebab-case keys because
`FormatterSettings::list_normalize` is `#[serde(skip)]`. They now route
through a new `from_public_json()` helper in core that lifts those keys
into `settings.list_normalize` before deserializing the rest. Discovered
while wiring the #88 baseline test.
