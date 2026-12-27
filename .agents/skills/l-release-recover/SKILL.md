---
name: l-release-recover
description: Explicitly resume unfinished release steps by PR, run ID or version.
disable-model-invocation: true
---

Read scripts/release/README.md and l-release. Resolve the PR, run or version to one round. Rebuild its ledger from reviewed head/base and merge SHA, CI and coordinator inputs, Git tag, release attempts and packed integrities, all registry versions, provenance, publisher and both dist-tags, GitHub Release, site deploy, smoke and sync ancestry. Preserve original destinations, SHA, version, permissions and --confirm boundary. Missing access, ambiguous ownership or mismatches stop work.

For unknown registry status re-query once then park. Never move tags, republish, change credentials or assume absence. For transient checks retry at most twice total per unchanged SHA, recording attempts. Source changes need a fresh audit, tests and reviewed PR (corrective PR after merge). Stop this attempt for a changed candidate. Resume only incomplete authorized steps. Require successful same-input coordinator dry run before production. For partial uploads reuse original failed jobs and packed artifacts after matching bytes and provenance. For missing dist-tags or Release alone use the manual’s finalize path. If only sync failed, retry just the main-to-current-develop PR. Record each result and remaining holds separately.

Use scripts/agent-workflows/delivery.mjs remaining with the complete approved round, current evidence and one ledger entry per destination before selecting any action. Require positive logs showing an absent version was never attempted. Unknown attempts stop even if a lookup looks empty. A verified upload can resume missing metadata only. Never retry the upload. Require original packed artifacts for any outstanding unattempted packages.
