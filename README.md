# @takazudo/mdx-formatter

AST-based markdown and MDX formatter with Japanese text support, powered by a Rust engine.

- **Edits your source, never re-serializes it** — the AST only decides where to edit, so everything the rules do not target stays as you wrote it
- **MDX** — JSX components, imports, exports, expressions
- **Japanese text** — punctuation and line breaks are preserved
- **Docusaurus admonitions** — `:::note` and friends are preserved
- **HTML blocks, GFM tables, YAML frontmatter, AI-authored lists** — tidied by rules you can configure
- **CLI and Node.js API**

## Installation

```bash
npm install @takazudo/mdx-formatter
```

Node.js 22.12 or later on macOS (arm64, x64), Linux (arm64, x64, glibc) or Windows (x64).

## Usage

```bash
# Check files (exits 1 if formatting is needed)
npx mdx-formatter --check "**/*.{md,mdx}"

# Format files in place
npx mdx-formatter --write "**/*.{md,mdx}"

# Preview every change on stderr without touching files
npx mdx-formatter --dry-run "**/*.{md,mdx}"

# Format stdin to stdout
cat file.md | npx mdx-formatter --stdin
```

Quote the globs. An unquoted `*.md` is expanded by the shell into explicit paths, and those bypass `.gitignore` and the config's `exclude`.

```javascript
import { format } from '@takazudo/mdx-formatter';

const formatted = await format('# Hello\nWorld');
console.log(formatted); // '# Hello\n\nWorld'
```

Configure the rules in `.mdx-formatter.json` or under the `"mdx-formatter"` key of `package.json`.

## Documentation

**[mdx-formatter.takazudomodular.com](https://mdx-formatter.takazudomodular.com/)**

- [CLI usage](https://mdx-formatter.takazudomodular.com/docs/overview/usage) and [API reference](https://mdx-formatter.takazudomodular.com/docs/overview/api)
- [Configuration](https://mdx-formatter.takazudomodular.com/docs/overview/configuration) and [options](https://mdx-formatter.takazudomodular.com/docs/options)
- [Formatting rules](https://mdx-formatter.takazudomodular.com/docs/formatting)
- [Browser usage (WASM)](https://mdx-formatter.takazudomodular.com/docs/overview/browser-usage) and [Rust crate](https://mdx-formatter.takazudomodular.com/docs/architecture/rust-crate)
- [Changelog](https://mdx-formatter.takazudomodular.com/docs/changelog)

## Development

Needs Node.js, pnpm (`mise install` sets up both) and a Rust toolchain.

```bash
pnpm install
pnpm build:rust   # Native module; the tests need it
pnpm build
pnpm test
```

The doc site lives in `doc/`; start it with `pnpm doc:start`.

## License

MIT
