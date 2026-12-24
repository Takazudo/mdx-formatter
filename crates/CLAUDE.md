# crates/ — Rust Formatting Engine

- `. "$HOME/.cargo/env"` first if `cargo` is not on PATH
- **Edit source lines, never re-serialize the AST.** The AST holds decoded and normalized values (attribute entities, YAML numbers), so any text written to the output must come from the source
- **WASM cannot catch a panic.** An input that panics inside a dependency has to be avoided before the call; `catch_unwind` protects only the native module
- markdown-rs panics on some inputs in debug builds only. Compare old and new output with `--release` builds
- New rules emit one `ReportEntry` for each change (`--dry-run` shows them)
- A rule must reach a fixpoint within the pass limit, or the whole file is returned unformatted. Test idempotency for every new rule
- `mdx-formatter-cli` is not published and does not mirror new CLI options of the npm package
