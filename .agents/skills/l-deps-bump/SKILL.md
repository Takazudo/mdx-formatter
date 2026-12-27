---
name: l-deps-bump
description: Explicitly reconcile native dependency advisories and one Takazudo plan per update.
disable-model-invocation: true
---

Run `node scripts/agent-workflows/dependencies.mjs` once (read-only composite) with the local resolver and one inventory. Capture manager-native JSON audit reports before editing (pnpm audit --json here, npm audit --json only at npm roots). Stop on registry, auth or malformed results. For other managers confirm supported native equivalents before proceeding. Include l-zudo-bump review exactly once from its supplied plan. Compare manager outdated data with published advisory remediation versions and applicable third-party patch/minor releases. Review peers, co-version pins, consumers, policy and generated resources per l-zudo-bump. Present one reconciled diff per lock root.

Default and --dry-run stop at the report without writes, installs or commits. Only with explicit approval apply the reviewed changes together once per root. Use the pinned native manager, update lock then frozen install and run project and docs gates. Never npm install in pnpm, force fixes, suppress advisories, weaken policy, add blanket overrides or take unrelated majors. Compare final native reports to baseline and record resolved, remaining and new issues, blocked actions, version changes, reasons and tests. Preserve exceptions. Target develop without publishing.
