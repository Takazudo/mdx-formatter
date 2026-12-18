# ZUDO_DEPS_PINS

Provenance for artifacts vendored or generated from first-party (takazudo/zudolab) upstreams.
Updated by /dev-bump-zudo-deps on every sync — keep `pinned:` accurate.

## zudo-doc

- repo: zudolab/zudo-doc
- what: doc-site scaffold files copied from the create-zudo-doc templates, partially customized
- files: doc/pages/index.tsx, doc/pages/docs/[[...slug]].tsx, doc/pages/[locale]/docs/[[...slug]].tsx, doc/src/styles/global.css, doc/tsconfig.json, doc/scripts/setup-doc-skill.sh
- source: packages/create-zudo-doc/templates/base/, packages/create-zudo-doc/templates/features/i18n/files/
- track: releases
- pinned: a005fa70308a6393b8d6d7c6091d0e2a368c8726 (v17.0.2)
- updated: 2026-12-18
- sync: npm pack create-zudo-doc@<version>, copy the template files over the listed files, then re-apply notes
- notes: both doc-route stubs carry the generator's docHistory patch (DocHistoryBoundary merged into createChromeLoader's host bindings, see create-zudo-doc dist/features/doc-history.js); global.css keeps the formatter playground tokens and .fp-\* rules below the import chain; templates/base/scripts/check-links.js is intentionally not adopted (see doc/CLAUDE.md); doc/package.json dev scripts follow the scaffold (run-parallel, dev:sources)
