---
name: l-zudo-bump
description: Plan or explicitly apply reviewed Takazudo dependency changes.
disable-model-invocation: true
---

Run `node scripts/agent-workflows/resolve-bumps.mjs [all|@takazudo/name ...] [--json] [--dry-run]`. In a composite use its single supplied inventory and plan. Dry-run forbids all writes, installs, copies and commits even with --apply. On errors stop. Examine floating and special specs separately, validate every peer range against consumer versions, inspect catalogs, overrides, templates and all generated or vendored resources in ZUDO_DEPS_PINS.md even with no changes.

Compare published release notes and package diffs for user impact. Stop for stale tags, graduation or compatibility decisions. Review exact changes, co-version pins and consumer adaptations. Only after explicit approval run the same command with --apply and the printed --review=<digest>. Reconcile reviewed generated resources, lockfiles and affected consumers together. Use the pinned manager at each affected root, frozen reinstall and run AGENTS.md checks including docs. Report old/new versions, reasons, tests, decisions and unresolved work in a develop PR. No release.
