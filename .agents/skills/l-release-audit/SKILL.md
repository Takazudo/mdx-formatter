---
name: l-release-audit
description: Inspect the actual delivery diff and report release readiness without writes.
---

Read scripts/release/README.md and scripts/release/package-list.mjs. Accept PR, commit or range and intended targets. Use read-only GitHub, git and registry reads. Never edit, install, dispatch or claim a round.

For each package and the site establish last successful verified delivery from provenance, tags and Production Deploy records. Compare its tree to the exact candidate (before integration inspect both sides and merge changes). List commits, changed paths and unrelated work. Missing evidence is a hold. Recheck after edits and on every new head or base including bots.

For each affected API, CLI, browser/WASM surface, default, migration, README, English and existing Japanese guides, examples, templates, skills and package changelog, give path/line or run evidence, gap, impact, reason and correction. Explain unaffected omissions. Check shared CHANGELOG.md and version page, all seven versions, workspace pins, lock, matrix, generated outputs and packed contents. Recommend combined semver, publication or skip per target and smoke paths. Report required versus observed approvals and current checks, including skips.
