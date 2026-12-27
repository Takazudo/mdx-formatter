# Releasing the npm packages

Seven packages share one version: `@takazudo/mdx-formatter`, its five platform packages and `@takazudo/mdx-formatter-wasm`, the browser build, which users install directly and which is never a dependency of the root. `package-list.mjs` is the one list that the scripts read. All of them publish from `.github/workflows/release.yml` through npm trusted publishing (GitHub OIDC). No npm token is used anywhere: the publish and repair jobs refuse `NPM_TOKEN`, `NODE_AUTH_TOKEN` and npmrc tokens instead of falling back to them.

Use `l-release` in .agents/skills (legacy alias `l-make-release`). Run `l-release-audit` before and after edits and `l-release-recover` for interrupted work. Claude and Grok adapters forward all arguments.

After cutover use develop for daily and sync PRs. Freeze develop, branch from current main and merge the frozen commit with history. Audit the combined diff and release only affected targets. Site-only updates end after a verified Production Deploy and changed-route smoke. Internal changes can skip package publishing. Sync accepted main into current develop by reviewed PR after delivery.

Stable versions only. Every release publishes under `latest` and then moves `next` to the same version on every package; `next` is never deleted.

## Normal path (Claude Code Cloud, Codex Cloud or anywhere without tag rights)

1. **Release PR.** Bump with `/l-release` (version, `pnpm sync:napi-versions`, lockfile, changelog page) on a branch, open a PR, let CI pass, and merge it to `main`.
2. **Freeze the candidate.** Wait for `ci.yml`'s push run on `main` to be green for the merge commit. That full 40-character SHA is the candidate. Do not swap it later for a newer `main`.
3. **Coordinator dry run.** Dispatch `release-coordinator.yml` on `main` with `version`, `sha` and `dry_run=true` (the default). It only reads: version and package lockstep at the SHA, lockfile and changelog, SHA on `main`, CI for exactly that SHA, tag absent or identical, npm readable and not regressed. Read its summary and warnings.
4. **Production start (explicit).** A person confirms, then the same inputs are sent with `dry_run=false`. The gate requires a successful matching dry run among the latest 100 main coordinator runs at the same control commit. If main advanced, repeat the dry run with the original candidate SHA before proceeding. The coordinator creates `v<version>` at the SHA with the run's `GITHUB_TOKEN` and dispatches `release.yml` at that tag. A green coordinator only means the tag exists and one `release.yml` run was started or found.
5. **Confirm the release.** The `release.yml` run must be green. Its `finalize` job prints a table for every package: exact version, integrity, provenance run, trusted publisher, `latest` and `next`. It then creates (or confirms) the GitHub Release. Check also:

   ```bash
   node --input-type=module -e "import { packages } from './scripts/release/package-list.mjs'; console.log(packages.join('\n'))" |
     while read -r PKG; do
       npm view "$PKG@<version>" version _npmUser.trustedPublisher dist.attestations.url
       npm view "$PKG" dist-tags --json
     done
   ```

### How to dispatch the coordinator

- **Claude Code Cloud and Codex Cloud:** the GitHub MCP tool `actions_run_trigger` with `method: run_workflow`, `workflow_id: release-coordinator.yml`, `ref: main`, `inputs: { version, sha, dry_run }`. Read the result back with `actions_list` (`list_workflow_runs` for `release-coordinator.yml`, then `release.yml` filtered by branch `v<version>`) and match runs by title, SHA, run id and attempt. Where that tool is missing, `gh api -X POST repos/Takazudo/mdx-formatter/actions/workflows/release-coordinator.yml/dispatches` with the same inputs works. A cloud git proxy may refuse tag pushes; this route does not need them.
- **Actions UI (fallback):** Actions → _Release coordinator_ → _Run workflow_ → branch `main`, fill `version` and `sha`.
- **Local with `gh`:** `gh workflow run release-coordinator.yml --ref main -f version=<v> -f sha=<sha> -f dry_run=true`.

Do not add a PAT, an npm token or another credential to get around a missing capability. Report it instead.

### When the tag write is refused (HTTP 403)

The coordinator prints GitHub's message, the `x-accepted-github-permissions` header if sent, and the candidate, control (coordinator) and workflow commits. It separates confirmed facts from guesses. In another repository a 403 on GITHUB_TOKEN tag creation was observed once for a candidate whose `.github/workflows/` differed from `main`; that cause is a hypothesis, not GitHub documentation. A person decides whether to push the tag with their own credentials or freeze a new candidate. Re-sending the coordinator with the same inputs is always safe.

### Local path (person with tag rights)

Pushing `v<version>` at the candidate still starts `release.yml`, which runs the same gate. The coordinator remains the recommended route because it re-checks everything first and never moves a tag.

## What `release.yml` does

| job         | permissions                       | does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `gate`      | contents/actions read             | real runs only at `refs/tags/vX.Y.Z` whose tag names this commit; full candidate gate; decides build/publish/finalize-only                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `build`     | contents read                     | the native binaries on their OS runners, and the WASM package                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `pack`      | contents read                     | lockstep check (`sync-napi-versions.mjs --check`), `tsc` + `vitest` against the Linux binary that ships, then packs once (natives and WASM with `npm pack`, root with `pnpm pack`, which turns `workspace:X.Y.Z` into `X.Y.Z`); verifies each tarball (exact pins, no `workspace:`, files, bin, types, exports, os/cpu, binary header, no newer glibc for ARM than for x64), installs the packed root + Linux x64 package to run the library and CLI, and formats with the packed WASM package; uploads the tarballs with sha512 integrities |
| `smoke-arm` | contents read                     | the same install test on an ARM runner, with the same tarballs                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `publish`   | contents read, **id-token write** | Node 24.22.0 + npm 11.21.1 (OIDC dist-tag needs ≥11.21.0 or ≥12.2.0); no `registry-url`; refuses any npm token. `npm publish <tgz> --provenance` for the natives and WASM, each visible with identical integrity before the next, then the root. Then `latest` and `next` on every package                                                                                                                                                                                                                                                   |
| `finalize`  | contents write                    | registry read-back (integrity vs packed manifest, SLSA provenance for this repo/workflow/tag/commit, trusted publisher for packages this run uploaded, both dist-tags), then creates or confirms the GitHub Release from the changelog page                                                                                                                                                                                                                                                                                                  |

`workflow_dispatch` with `dry_run=true` on any branch runs `build`, `pack` and `smoke-arm` only. That is the artifact-only native verification: no npm write, no Release.

Publication, dist-tag synchronization and the GitHub Release are recorded separately (`publish` output `published_here`, the `finalize` evidence table, the Release URL), so a red job tells you which one is incomplete.

## Resume and partial failure

First follow l-release-recover. Reconcile every package, site and metadata result before retry. Require positive evidence that any absent version was never attempted. Uncertain attempts, missing artifacts and mismatched provenance block another run. For verified uploads complete only missing metadata. Limit transient retries to two per unchanged SHA.

- Registry reads are fail-closed: network errors, 401/403/404/429/5xx and malformed JSON are "unknown" and stop the job (CLI exit 3). Only a readable package document that lacks the version counts as "not published".
- An existing version is accepted only when its integrity equals this run's packed tarball. Different bytes stop the run. A version is never republished.
- **Resume a failed run with "Re-run failed jobs" on that same run**, or send the coordinator again: after a partial publish it re-runs the failed jobs of the original run so the same packed tarballs are used. A fresh run rebuilds the natives and will stop if npm already holds other bytes.
- When every package already has the version, `publish` uploads nothing; it checks that their provenance names this tag and commit, then only synchronizes dist-tags.
- Dist-tags never move backwards: a newer `latest`/`next` stops the run before any upload.
- `release.yml` and `repair-tags.yml` share the `npm-release-and-tag-repair` concurrency group. The coordinator uses its own group and never waits on a run it starts.

## npm trusted publisher settings (owner, on npmjs.com)

Configure each package under Settings → Trusted publishing. The repair publisher belongs on the original five packages only: the two that joined in 2.0.0 (`-linux-arm64-gnu`, `-wasm`) get none. Configurations cannot be edited, only deleted and recreated.

| field                | release publisher                | repair publisher    |
| -------------------- | -------------------------------- | ------------------- |
| Provider             | GitHub Actions                   | GitHub Actions      |
| Organization or user | `Takazudo`                       | `Takazudo`          |
| Repository           | `mdx-formatter`                  | `mdx-formatter`     |
| Workflow filename    | `release.yml`                    | `repair-tags.yml`   |
| Environment          | _(empty)_                        | _(empty)_           |
| Allowed actions      | `npm publish` and `npm dist-tag` | `npm dist-tag` only |

Since September 2026 npm also allows `npm stage publish` on every new configuration automatically; that is expected and unused here. The coordinator needs no npm configuration.

npm states a new configuration expires unless its first successful publish happens within two days. Whether a dist-tag-only use (the repair publisher) counts as that first use is not stated by npm; treat the repair publisher as **unverified** until it has been used successfully, and recreate it if it shows as expired. Registration alone is not proof that OIDC publishing works; the proof is a real release whose versions show `_npmUser.trustedPublisher` and a provenance run id from `release.yml`.

After a real OIDC release has succeeded, the owner may switch Settings → Publishing access to "Require two-factor authentication and disallow tokens", then delete the repository secret `NPM_TOKEN` and revoke the shared npm token. Those are separate operations; none is needed to release.

## Adding a new package

A trusted publisher can only be added to a package that exists, so the owner first reserves the name on npm, once:

1. Add the package to `package-list.mjs` and to everything that `AGENTS.md` names beside it, and merge a version bump that is ready for release.
2. The owner publishes version `0.0.1` with the dist-tag `latest` from their own machine, with an npm login and two-factor authentication. It holds only `package.json` (name, version, description, license, repository) and a README that says that the name is reserved. It holds no binary, so it can never be mistaken for a release.
3. The owner adds the release publisher from the table above.
4. Release with `/l-release` within two days, before the publisher expires. This replaces the reservation under `latest` and adds `next`.

This is the only npm publish outside `release.yml`. Agents never do it on their own, and an existing package never needs it.

Until step 2 is done, the gate stops with "HTTP 404" for the package: a missing package is "unknown", never "not published". A version older than the root's and a missing `next` tag are fine.

## Historical stable-only `latest` repair

`repair-tags.yml` restores `latest` to a stable version on the five packages of that time (the September 2026 incident). It has its own list, `repairPackages` in `tags.mjs`; do not add newer packages to it. It never publishes, never changes `next` and is dry-run by default. For a partial current release, resume `release.yml` instead.

1. The `plan` job refuses while any `release.yml` run is queued or running, validates that the target is the newest stable on all of them and prints the plan. Dispatch: Actions → _Repair npm latest tags_ on main, `stable_version`, `dry_run=true`.
2. Save the five `npm view <package> dist-tags --json` results as the rollback record.
3. Dispatch again with `dry_run=false`. The `apply` job (OIDC, `npm dist-tag` only) re-checks for active releases and re-reads every package before each write. A partial failure lists the updated packages; rerunning skips them.

Only roll back a repair with authorized credentials after re-reading tags, never over a newer stable, and never by changing `next`.

## Local helpers

```bash
node --test scripts/release/*.node-test.mjs   # policy, gate, coordinator, pack and workflow tests
node scripts/release/tags-cli.mjs gate --version <v> --sha <sha>   # read-only candidate gate (public API)
node scripts/release/tags-cli.mjs verify --version <v> --sha <sha> # read-only registry/provenance check
node scripts/release/tags-cli.mjs repair <stable> --dry-run          # read-only repair plan
```

Exit codes: 0 ok, 1 refused or failed, 2 usage, 3 inconclusive (read again later; never a "no").
