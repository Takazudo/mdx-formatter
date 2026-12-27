---
name: l-release
description: Explicitly prepare or ship a frozen mdx-formatter round through reviewed main integration and OIDC.
disable-model-invocation: true
user-invocable: true
argument-description: 'Optional: major, minor, patch — stable release with that bump. No argument: analyze commits and pick the bump autonomously (a leftover X.Y.Z-next.N version is finalized to X.Y.Z). --confirm — interactive mode: present the bump proposal and wait, and stop before tagging instead of publishing.'
---

# /l-release

One-call orchestrator for releasing `@takazudo/mdx-formatter` and the packages that share its version: five platform packages and the WASM package. Bumps the version, syncs those packages, writes a changelog doc, integrates the bump on `main`, waits for CI on that exact commit, then dispatches `.github/workflows/release-coordinator.yml`: a read-only dry run first, then the real start. The coordinator creates the `v*` tag at the frozen SHA with Actions' own token and explicitly dispatches `release.yml`, which builds the napi binaries, packs once, publishes **every package** through OIDC trusted publishing, moves both `latest` and `next`, verifies the registry and creates the GitHub Release. Before production validate the full ledger with remaining(round, evidence) in scripts/agent-workflows/delivery.mjs. See contract.test.mjs for the evidence format. Require distinct approval for the exact authorized targets and the frozen refs. Refuse unknowns and skipped checks. Read [the release manual](../../../scripts/release/README.md) first.

## Authorization and preflight

Explicit invocation only. Keep preparation, merge and production permissions separate. A person's explicit instruction to ship this exact round can authorize production in advance. Otherwise stop before Step 9 for confirmation. Never infer permission from labels or commit text.

**`--confirm` option (opt-in interactive mode).** When the invocation includes `--confirm` (e.g. `/l-release --confirm`, `/l-release minor --confirm`), restore interactive behavior: present the Step 3 proposal and **wait for explicit user confirmation** before the first mutation (Step 4), and **stop after Step 8 (coordinator dry run green)** — report the version, the frozen SHA and the coordinator inputs for `dry_run=false`, and let the user start it. Use this when the version strategy or release notes need vetting.

## Architecture (why this works)

- `scripts/release/package-list.mjs` is the one list of packages that the release scripts use. The platform packages in it are **pnpm workspace members** under `npm/`, declared on the root as pinned `workspace:X.Y.Z` optionalDependencies. They resolve locally at bump time — before the new versions exist on the registry — so the lockfile stays consistent and bump-commit CI is green. (The pre-workspace flow could never have green CI on the bump commit: `ERR_PNPM_OUTDATED_LOCKFILE`, see v1.2.1 history.)
- `scripts/sync-napi-versions.mjs` keeps every `package.json` version (the WASM package in `npm/wasm` included) + the `workspace:` specifiers lockstep with the root version.
- `release.yml` packs once — the platform and WASM packages with `npm pack`, the root with `pnpm pack` (which rewrites `workspace:X.Y.Z` → exact `X.Y.Z`) — verifies the tarballs and the shipped Linux binary, then publishes those exact files with `npm publish <tgz>` through OIDC, the root last. An existing version must have identical bytes; a version is never republished.
- **Stable releases only — no prereleases.** The `-next.N` line was retired after `1.3.0-next.5`. Every release publishes under `latest`, then `release.yml` moves `next` to the same version, so `next` is just an alias of `latest` and anyone still installing `@next` lands on the stable release. Don't delete the `next` tag: `@next` installs would fail.
- **No npm token.** npm authenticates the `publish` job through GitHub OIDC (trusted publisher: owner `Takazudo`, repo `mdx-formatter`, workflow `release.yml`, no environment, allowed `npm publish` + `npm dist-tag`, on each package). The job refuses `NPM_TOKEN` / `NODE_AUTH_TOKEN` / npmrc tokens rather than falling back to them.
- **Why a coordinator.** A cloud session (Claude Code Cloud, Codex Cloud) may have no authenticated `gh`, and its git proxy can refuse tag pushes. `release-coordinator.yml` (dispatched on `main`) creates the tag with Actions' own `GITHUB_TOKEN` and dispatches `release.yml` explicitly, because a tag created with `GITHUB_TOKEN` does not trigger push workflows.

## Boundaries

- This skill **never** runs `npm publish` / `pnpm publish` / `npm dist-tag` locally and never adds an npm token, PAT or other credential. Publishing happens only in `release.yml`. A package that is not on npm yet is reserved by the owner first (README, "Adding a new package").
- The GitHub Release is created by `release.yml`'s `finalize` job after all packages and both dist-tags are verified.
- Never move or delete a `v*` tag. The coordinator refuses a tag at another commit and keeps an identical one.
- Never create a prerelease (`X.Y.Z-next.N` or any other suffix), even if asked for "next". Ship a stable version instead.

## Step 1: Preconditions

Verify ALL of the following. If any check fails, stop with a clear message.

1. Fetch main and develop. Check origin, access, open and recent release PRs, branches, runs, tags, registry and deployments. Reconstruct the delivery ledger per target (last verified SHA, version, integrity, run, tags and smoke result). Resume existing work with l-release-recover first. Record exact main M and develop D. Use a clean branch from M.
2. Working tree is clean (`git status --porcelain` returns empty)
3. Know which GitHub capabilities exist: `gh`, `gh api`, or the GitHub MCP tools (`actions_run_trigger`, `actions_list`, `create_pull_request`, `merge_pull_request`). In a cloud session `gh auth status` can fail while `gh api` works, so try a read such as `gh api repos/Takazudo/mdx-formatter` before you decide. If none of them can dispatch a workflow, stop after Step 7 and hand the user the coordinator inputs (Actions UI fallback).
4. **Only when a package has not yet been published through OIDC (`_npmUser.trustedPublisher` is missing on its latest version):** ask the user to confirm on npmjs.com that this package has an active (not expired) trusted publisher for `release.yml` allowing `npm publish` and `npm dist-tag`. npm expires a new configuration that sees no successful publish within two days; registration alone does not prove OIDC publishing works. You cannot read these settings without the owner's login.
5. Tags are fresh and at least one `v*` tag exists:

   ```bash
   git fetch --tags origin
   git tag -l 'v*' --sort=-v:refname | head -1
   ```

Read l-release-audit against each delivered SHA and the prospective merged tree. Show all included commits and paths. Stop for any unauthorized extras or conflicts, including a narrow request that would pick up other work. Decide site and npm impact separately. Skip Steps 2 and 4a–4d and 8–11 for no npm impact. Still obtain approval, integrate, verify site and sync as applicable. Never publish simply because main advanced.

## Step 2: Determine Next Version

Read the current version from the root `package.json`.

### No argument

- Current is a leftover prerelease `X.Y.Z-next.N`: finalize it → `X.Y.Z` (analyze commits since the last **stable** tag, skipping `-next.*` tags).
- Current is stable `X.Y.Z`: analyze commits since the last tag (Step 3) and pick autonomously:
  - breaking changes → **major**
  - new features → **minor**
  - otherwise → **patch**

### `major` / `minor` / `patch` argument

Stable release with that bump from the current stable version (e.g. `patch`: `1.2.1` → `1.2.2`). If the current version is a leftover prerelease, bump from its base (`1.3.0-next.5` + `patch` → `1.3.0`, + `minor` → `1.3.0`, + `major` → `2.0.0`).

### Guard: version must not already exist on npm

A partially recovered prior run may have published the computed version even though the local state suggests otherwise. Check all seven registry documents before choosing a version. Example for the root:

```bash
node -e "fetch('https://registry.npmjs.org/@takazudo%2fmdx-formatter',{headers:{'Cache-Control':'no-cache'}}).then(async r=>{if(r.status!==200)throw new Error('HTTP '+r.status);const d=await r.json();console.log(d.versions['<version>']?'TAKEN':'FREE')}).catch(e=>{console.error('UNKNOWN',e.message);process.exit(3)})"
```

`TAKEN` → stop and reconcile prior delivery with l-release-recover. Only for a distinct confirmed delivered round recompute and re-check. `UNKNOWN` (network, 4xx/5xx) is not "free": retry later or stop.

## Step 3: Analyze Changes and Propose

```bash
git log <verified-delivery>..<D> --oneline
```

Categorize each commit **by judgment** (this repo uses `[formatter]` / `[doc]` / `[misc]` / `[claude]` scope prefixes, not conventional commits — read the subjects and classify):

- **Breaking Changes**: API/CLI behavior changes consumers must adapt to
- **Features**: new capabilities
- **Bug Fixes**: fixes to formatting behavior, CLI, or shipped binaries
- **Other Changes**: docs, CI, deps, internal refactors

Present the proposal:

```
Proposed bump: {current} → {new} ({type})

Breaking Changes:
- description (hash)

Features:
- description (hash)

Bug Fixes:
- description (hash)

Other Changes:
- description (hash)
```

Only show sections that have entries.

- **Default (autonomous)**: the printout is for visibility only — proceed straight to Step 4.
- **With `--confirm`**: wait for explicit user confirmation before proceeding.

## Step 4: Claim, integrate and prepare

Recheck M and competing activity. Serialize by repository and destination using one remote branch release/round for the combined round. Create it atomically via GitHub create-ref at M, recording M, D and targets in the tracking record. On collision read and join the existing record, never overwrite it. Retain until delivered and synced. Merge only D (`git merge --no-ff <D>`), never the moving develop ref. Repair missing guides and notes here. Re-run l-release-audit after preparation.

### 4a. Bump the root version

Update the `version` field in the root `package.json` to the new version (no `v` prefix).

### 4b. Propagate to platform packages

```bash
pnpm sync:napi-versions
```

This rewrites the `npm/*/package.json` versions and the root's `workspace:X.Y.Z` optionalDependencies.

### 4c. Regenerate the lockfile

```bash
pnpm install --lockfile-only --no-frozen-lockfile
```

`--lockfile-only` updates `pnpm-lock.yaml` without touching `node_modules` (avoids the non-TTY purge abort). The platform entries are workspace links, so the new version always resolves. The expected diff is exactly the five `specifier: workspace:<old>` → `workspace:<new>` lines — if anything structural appears, stop and surface it.

### 4d. Write the changelog doc

Create `doc/src/content/docs/changelog/v{VERSION}.mdx`:

```mdx
---
title: 'v{VERSION}'
sidebar_position: { MAJOR * 1000 + MINOR * 100 + PATCH }
---

Released: {YYYY-MM-DD}

## Breaking Changes

- Description (commit-hash)

## Features

- Description (commit-hash)

## Bug Fixes

- Description (commit-hash)

## Other Changes

- Description (commit-hash)
```

Rules:

- Only include sections that have entries
- Use today's date
- Each entry: commit subject with the short hash in parentheses
- The changelog category sorts `desc`, so the position formula puts newer versions on top
- Also add a matching `## [{VERSION}] — {YYYY-MM-DD}` entry at the top of the root `CHANGELOG.md` (Keep a Changelog style), summarising the same changes

When finalizing a leftover prerelease, analyze ALL commits since the last **stable** tag (skipping `-next.*` tags) so the changelog covers the whole prerelease line.

## Step 5: Build and Test

```bash
pnpm build:rust && pnpm build && pnpm test
```

`pnpm build:rust` refreshes `crates/mdx-formatter-napi/mdx-formatter-napi.node` so the tests exercise the current Rust code, not a stale local binary. If anything fails, preserve work and fix only owned changes before retesting.

## Step 6: Atomic Commit, Integrate on main

Stage only reviewed preparation changes, including repaired guides, in one commit. Skip this commit for an unchanged integration tree. Example for an npm round:

```bash
git add package.json npm/*/package.json pnpm-lock.yaml
git add doc/src/content/docs/changelog/v{VERSION}.mdx CHANGELOG.md
git commit -m "[misc] Bump to v{VERSION}"
```

Push release/round and open a PR to main. Include any reviewed docs fixes. Re-audit final paths and commits including bots. Require independent approval and fresh successful test (22.12), test (24), test (26), Build Documentation Site and all required checks on the current head and base. Refuse commit messages containing CI skip directives. Check every required job conclusion directly. Skipped, missing or stale results block. If main moved, reconcile and repeat review without adding later develop. With authorization merge normally with an expected head guard. Read SHA from the accepted PR merge commit and verify parents and main ancestry.

## Step 7: Wait for CI on the exact candidate

`ci.yml`'s **push** run on `main` for exactly `SHA` must be green (a PR run does not count). Read `ci.yml`'s runs for branch `main` (`gh api`, or `actions_list` → `list_workflow_runs`) and match `head_sha`. In Claude Code with a working `gh`, `/watch-ci --branch main --commit <SHA>` does that. If it was cancelled by a later push, re-run it; do not freeze another commit.

## Step 8: Coordinator dry run

Dispatch `release-coordinator.yml` on `main` with `version={VERSION}`, `sha=<SHA>`, `dry_run=true`:

- With `gh api`: `gh api -X POST repos/Takazudo/mdx-formatter/actions/workflows/release-coordinator.yml/dispatches -f ref=main -f 'inputs[version]={VERSION}' -f 'inputs[sha]=<SHA>' -F 'inputs[dry_run]=true'`.
- With the MCP tools: `actions_run_trigger` (`method: run_workflow`, `workflow_id: release-coordinator.yml`, `ref: main`, `inputs: {version, sha, dry_run: true}`).
- With `gh`: `gh workflow run release-coordinator.yml --ref main -f version={VERSION} -f sha=<SHA> -f dry_run=true`.

Find the run titled `Release coordinator v{VERSION} @ <SHA> (dry run)` and wait for it. It must be green; read its summary (CI run, npm state, warnings). For failure follow l-release-recover. Exit-3 style messages ("unknown", "pending") mean "check again later", never "not published".

**With `--confirm`: STOP HERE** and report `version`, `SHA` and the `dry_run=false` inputs.

## Step 9: Start the release

Check production authorization and a successful coordinator dry run for exactly this version and SHA. Send the same inputs with `dry_run=false`. The `tag` job creates `v{VERSION}` at `SHA` (or keeps an identical one), and the `dispatch` job starts `release.yml` at the tag and prints the run id and attempt. A green coordinator is **not** a finished release. If the tag job reports HTTP 403, do not work around it with another credential; report GitHub's message and the candidate/control/workflow SHAs it printed and let the user decide (push the tag with their credentials, or freeze a new candidate).

## Step 10: Watch the Release run

Follow the `release.yml` run the coordinator reported (match run id, tag `v{VERSION}` and `SHA`). Inspect the result (`actions_get` → `get_workflow_run`, or `gh run view <id> --json status,conclusion`) — never a foreground sleep.

- **Success:** `finalize` printed the evidence table for all packages and the GitHub Release URL.
- **Failure:** read the failed job log and apply l-release-recover before any action. Only if cleared, re-send the coordinator with the same inputs: it reuses an active run, re-runs the failed jobs of the original run after a partial publish (same packed tarballs), or starts a new run when nothing was published. Never move the tag, never republish.

## Step 11: Verify + Final Report

```bash
node --input-type=module -e "import { packages } from './scripts/release/package-list.mjs'; console.log(packages.join('\n'))" |
  while read -r PKG; do
    npm view "${PKG}@${VERSION}" version _npmUser.trustedPublisher dist.attestations.url
    npm view "${PKG}" dist-tags --json
  done
```

Report separately: npm publication (the exact version of every package, trusted publisher, provenance run id), dist-tags (`latest` and `next` = `{VERSION}` on every package), the tag (`v{VERSION}` → `SHA`), and the GitHub Release URL, plus the coordinator and release.yml run URLs.

## Finish every round

Record npm verification for every package and GitHub Release separately. Verify Production Deploy at SHA and smoke changed site paths. Record justified skips. Sync accepted main into current develop by normal reviewed PR preserving concurrent work. Verify ancestry before retiring the claim.

## Failure Recovery

Follow l-release-recover first. All retries below are subject to its budget and original authorizations.

### Build or test failure (Step 5)

Nothing is committed yet. Preserve work, fix the issue, re-run the skill.

### CI fails on the bump commit (Step 7)

Use l-release-recover and a reviewed corrective PR. Do not tag until green.

### release.yml fails (Step 10)

- Re-send the coordinator with the same `version` and `SHA`. It decides from observed state: an active run is reused, a partial publish re-runs the failed jobs of the original run (its packed tarballs are reused), nothing published → a new run. In the Actions UI, "Re-run failed jobs" on the original run is equivalent.
- `different bytes` in the publish log means npm already holds that version from another build. Do not force it; resume the original run instead, or leave the version and release the next patch.
- `registry ... unknown` / exit 3: the registry could not be read. Wait and re-run; it is never treated as "not published".
- Everything published but dist-tags or the GitHub Release missing → re-send the coordinator; `release.yml` then skips uploads, checks provenance, synchronizes the tags and finalizes.

#### OIDC authentication failures

`ENEEDAUTH`, `E404 Not Found - PUT` or `E403` from `npm publish` / `npm dist-tag` in the `publish` job mean npm did not accept the OIDC identity. Check, on npmjs.com for the failing package, that a trusted publisher exists with owner `Takazudo`, repository `mdx-formatter`, workflow `release.yml` (exact, with `.yml`), environment empty, and allowed actions `npm publish` and `npm dist-tag`; that the job still has `id-token: write`; and that npm is ≥ 11.21.0. Read the registry before retrying: a failed command does not prove nothing was published. Re-issuing an old npm token is **not** a fix; the workflows refuse tokens. If the owner decides to fall back temporarily, that is a separate, explicit change.

### Historical stable-only `latest` repair

The `repair-tags.yml` workflow remains for the September 2026 stable-only recovery. It does not implement the current both-tag policy. For a partial current release, re-send the coordinator (or "Re-run failed jobs" on the original `release.yml` run) so its byte-checked publish and both-tag synchronization complete. Use the stable-only repair workflow only when deliberately restoring stable `latest`; follow [scripts/release/README.md](../../../scripts/release/README.md) and verify that this is the intended policy for that incident.

### Rolling back before the coordinator created the tag

The Step 6 commit is atomic — one revert undoes the bump, the lockfile, and the changelog doc:

```bash
git revert --no-edit <BUMP_SHA>
# Open a reviewed corrective PR to main
```

If later commits already sit on top of the bump, do NOT revert; the stale version number is harmless — the next release bumps past it.

### Never delete published things

Never delete a pushed `v*` tag, a published GitHub Release, or unpublish an npm version. Abandoned/broken versions are superseded by the next bump.
