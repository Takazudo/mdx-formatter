---
name: l-b4push
description: >-
  Run comprehensive pre-push validation covering code quality, builds, tests, and doc site.
  Use when: (1) Completing a PR or feature implementation, (2) Before pushing significant changes,
  (3) After large refactors or multi-file edits, (4) User says 'b4push', 'before push', 'check
  everything', 'run all checks', or 'ready to push'.
user-invocable: true
allowed-tools:
  - Bash
---

# Before Push Check

Run `pnpm b4push` from the project root. This executes `scripts/run-b4push.sh` and runs the checks in order:

1. Code quality (root) - Prettier + ESLint
2. Build the current native formatter binary
3. TypeScript build - Compile to dist/
4. Unit tests - `pnpm test`
5. Build the playground WASM package and copy it into the doc site
6. Doc quality checks - TypeScript + ESLint + Prettier
7. Doc site build - Production build with zfb

The native formatter build, doc WASM build, and doc site build run directly in CI or when no local guard is configured or discovered. An isolated checkout needs no queue installation. Keep host resource limits and supervision in place.

Outside CI, b4push uses a nonempty `HEAVY_GUARD` path or the first executable `scripts/heavy-guard.sh` under `~/.claude` or `~/.codex`. A broken explicit path fails the build. Type checks, lint, formatting, and Vitest suites run without queueing.

The unit tests run only after the native build succeeds. Doc checks and the doc site build run only after the playground WASM build succeeds, so stale artifacts are never used when preparation fails.

## On failure

1. Read the failure output to identify which step failed
2. Auto-fix what you can:
   - Formatting: `pnpm check:fix` (root) or `cd doc && pnpm check:fix` (doc)
   - Lint: `pnpm lint:fix` (root) or `cd doc && pnpm lint:fix` (doc)
3. Re-run `pnpm b4push` to confirm all checks pass
4. Report the final status

Do not wrap the entire `pnpm b4push` command in another heavy guard. When present, the guard queues each build separately and prints a `heavy-guard: verdict=PASS|FAIL|ENV_SUSPECT` line.

- The runner treats status 75 from any of those three builds as a queue timeout even for a direct build. Check the logs before attributing it to the queue. b4push reports it as not run and returns 75 when no other check failed. Do not retry a queued step unguarded.
- `ENV_SUSPECT` → rerun once. Still red with no assertion / type / lint error → defer that step to CI under a `deferred-verification` issue and report it as deferred, never as passed
