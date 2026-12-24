# mdx-formatter Documentation Site

Built with [zudo-doc](https://github.com/zudolab/zudo-doc) on zfb. Needs Node.js >= 26.15.

- `@takazudo/zudo-doc` owns the layout, chrome, routes and islands. Keep authored docs in `src/content/` and customize through `zfb.config.ts` and `src/chrome-bindings.tsx`; do not fork a route stub or copy framework internals. `npx zudo-doc eject` only copies source, so read its remediation notes before relying on the copy
- The doc-route stubs under `pages/` come from the create-zudo-doc templates and look redundant. Do not delete them: `pnpm dev` needs them, and zfb finds `FormatterPlayground` through them. `ZUDO_DEPS_PINS.md` in the repository root records their source
- Components use zudo-react (`class`, `on:click`, `signal()`, `<Show>`), not React or Preact
- zudo-wind is not Tailwind and has no numeric spacing scale. After changing classes run `pnpm exec zfb wind audit --project-root . --fail-on error` (CI runs it too)
- `themePack` is unset on purpose, so the site follows the package default
- `ZFB_BUNDLER`, `ZFB_ROLLDOWN_PROTOTYPE` and `ZFB_ESBUILD_BIN` must stay unset
- The playground needs WASM files: run `pnpm build:wasm:doc` from the repository root before using it locally
- `pnpm dev:network` is for trusted networks only: it also serves the git history of the docs, including unpublished local commits
- `pnpm dev` rejects extra arguments. Pass zfb flags with `pnpm run dev:zfb -- <flags>`
- The scaffold's `scripts/check-links.js` is not adopted, because the existing link warnings would need an allowlist first. `zfb build` is the link check
- `src/content/docs-v-0x/` is the archived documentation of the TypeScript engine. Do not update it

## Content Conventions

### Frontmatter

- Required: `title` (string)
- Optional: `description`, `sidebar_position` (number), `category`
- Sidebar order is driven by `sidebar_position`

### Admonitions

Available in all MDX files without imports, via directive syntax: `:::note`, `:::tip`, `:::info`, `:::warning`, `:::danger`, `:::caution`, `:::details`. Each accepts an optional **bracketed** title: `:::note[Custom Title]`.

Docusaurus-style `{title="..."}` is **NOT supported**. MDX parses the braces as a JS expression, so it either fails the build with `ReferenceError: title is not defined` or is silently ignored. Always use the bracketed form.

### Headings

Do NOT use h1 (`#`) in doc content — the page title from frontmatter is rendered as h1. Start content headings from h2 (`##`).

### Built-in MDX components

`<CategoryNav category="..." />`, `<Tabs>` / `<TabItem>`, `<CodeGroup>` and others work without an import. Reference: https://zudo-doc.takazudomodular.com/docs/components/

## i18n

English is the default (`src/content/docs/`). Japanese (`src/content/docs-ja/`) is partial, mirrors the English directory structure and falls back to English for missing pages. When behaviour described on a Japanese page changes, update that page too.
