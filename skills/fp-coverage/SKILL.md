---
name: fp-coverage
description: Use when a user asks to raise unit-test, line, branch, statement, function, instruction, or combined coverage to an explicit target, close measured coverage gaps through behavior tests, or resume an interrupted coverage-improvement effort.
---

## FeaturePilot workspace

插件资源锚定、`${CLAUDE_PLUGIN_ROOT}` 路径映射、共享 `fp.mjs` 脚本与缺失即停止规则见 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md`；不要在消费者项目中搜索 `skills/**`。首次读该契约后执行。

# FeaturePilot Coverage Improvement

`fp-coverage` is the technology-neutral workflow for raising unit-test coverage without altering measurement contracts or hiding failures: `freeze metric -> fresh baseline -> triage -> ranked owner batch -> periodic full refresh -> fresh final gate`.

Use for raising coverage to an explicit target, closing machine-readable gaps via behavior tests, establishing a coverage gate with existing tools, or resuming coverage work. Do not use for read-only coverage queries, E2E/browser/visual coverage, coverage-config-only edits, or production bug fixes.

## Deterministic CLI helpers

```text
node "<plugin-root>/skills/_shared/scripts/fp.mjs" workspace env-probe --check coverage --root <project-root>
node "<plugin-root>/skills/_shared/scripts/fp.mjs" ledger coverage-parse --format cobertura|lcov|json|jacoco --file <report-path> --metric line|branch|statement|function --target <pct>
node "<plugin-root>/skills/_shared/scripts/fp.mjs" ledger next-id --dir <coverage-change-root> --prefix COV-ISSUE
```

`coverage-parse` computes exact unrounded `numerator / denominator / exactPct` and ranks top uncovered files directly from machine-readable reports.

## Non-negotiable invariants

1. `prefer-existing-coverage-toolchain`: reuse target project's existing runner, coverage tool, CI definition, config, and package manager before proposing missing tooling.
2. `metric-freeze`: freeze `source/include/omit/exclude`, branch mode, metric, target, test selection, and official final command before the fresh baseline.
3. `coverage-only-no-production-write`: write only tests, approved fixtures, declared coverage outputs, and current-change evidence unless user explicitly expands scope. An approved `coverage-tooling-bootstrap` is a narrow write scope for named coverage deps/declarations/minimum config only.
4. Coverage percentage and suite success are independent gates: a passing number with non-zero exit code is never completion.
5. Historical, local, estimated, rounded, or stale evidence can rank work but cannot prove the final result.
6. `fp-docs/changes/<slug>-coverage/.fp-coverage/progress.md` is a `bounded recovery index`, not an append-only command history and not a second completion authority; canonical task-owner checkboxes remain planned completion authority when present.
7. All coverage process state and tool reports stay under `coverage-change-root`: `fp-docs/changes/<slug>-coverage/`. Never write reports at project root (`forbid-project-root-coverage-output`).
8. Never overwrite user edits or broadly clean the worktree; reconcile only provenance-proven outputs.

## State model

Record exactly one state: `RESOLVING`, `BASELINING`, `TRIAGING`, `ITERATING`, `FINAL_VERIFYING`, `BLOCKED`, or `COMPLETE` (never invent partial-complete states).

## Coverage change identity and artifact root

Normalize `coverage-change-root` as `fp-docs/changes/<slug>-coverage/` (append `-coverage` once; reuse existing dir on resume; ask if ambiguous). Never create root-level `.fp-coverage/`, `coverage.xml`, or `htmlcov/`.

```text
fp-docs/changes/<slug>-coverage/
├── issues.md                                  # lazy: first qualifying code issue
├── final-report.md                            # completion boundary, before COMPLETE
├── .fp-coverage/
│   ├── progress.md                            # bounded current state/index
│   ├── contract.md                            # frozen contract and approvals
│   ├── baselines/<run-id>.md                  # immutable initial/periodic full evidence
│   ├── batches/<batch-id>.md                  # owner RED/GREEN evidence
│   └── verifications/<run-id>.md              # immutable final-gate attempts
└── <declared coverage outputs: .coverage, coverage.xml, htmlcov/, lcov, json, etc.>
```

Redirect every coverage output beneath `coverage-change-root` **before** execution. Any command/wrapper writing coverage output at project root first is `UNKNOWN` or `BLOCKED` and must not run (run-then-move is forbidden). Tests/fixtures remain in the project's established test paths.

## Phase 1: Resolve and freeze

Run `workspace env-probe --check coverage` and inspect smallest relevant sources (`fp-docs/manifest.md`, relevant settings/intel as navigation, current change artifacts, CI/test/coverage configs, `git status --short`, HEAD). Resolve/confirm exact target & metric, repo vs owner scope, numerator/denominator, `source/include/omit/exclude`, branch mode, official baseline/final & owner commands, writable/protected paths, redirected coverage outputs, production-bug/xfail policy, and budget.

`target-must-be-explicit-or-proven`: target must come from user request or an authoritative project gate the user asked to satisfy; otherwise remain `RESOLVING` and ask (`must not infer target from historical or local coverage`).

### Metric freeze

Persist `.fp-coverage/contract.md` before baseline. Anti-regression anchors:
- `forbid-expand-omit-exclude`
- `forbid-shrink-source-include`
- `forbid-disable-branch`
- `forbid-change-metric`

Contract changes require separate explicit approval, invalidate prior evidence, and require a new baseline.

## Phase 2: Classify command safety

Inspect every script, wrapper, alias, and config before execution:
- `SAFE_WITH_DECLARED_OUTPUTS`: writes only enumerated caches/temp/declared coverage outputs beneath `coverage-change-root`.
- `APPROVED_COVERAGE_TOOLING_BOOTSTRAP`: only after approval gate below.
- `UNSAFE` / `UNKNOWN`: must not run.

Capture HEAD, `worktree fingerprint`, protected path state, and config/dependency fingerprints before first run. Coverage-only mode `must not install or upgrade dependencies` silently.

### Missing coverage tooling: approval-gated bootstrap

If tests pass but no trustworthy coverage tool/machine-readable report exists, stay `RESOLVING`, mark coverage `CANNOT_VERIFY`, and follow `prefer-existing-coverage-toolchain`: (1) reuse existing tool/CI command; (2) add coverage plugin for established runner; (3) propose runner+coverage only when none exists.

`django-fallback-only-without-existing-coverage`: for a proven Django project lacking coverage, recommend `pytest-cov` if pytest exists, else `pytest + pytest-cov` (`pytest-django` only if tests need it); never override an existing coverage.py/tox/nox/CI solution.

Present one `approval gate` detailing: framework/runner/pkg-manager evidence, exact deps & rationale, exact install command & every declaration/lock/config file to edit, resolved source & frozen metric/omit rules, outputs beneath `coverage-change-root`, and rollback boundary. Without explicit approval do not install or write config (if unsafe/unprovable, enter `BLOCKED`).

After approval, execute only `coverage-tooling-bootstrap` with the existing package manager, `persist dependency declaration` + lock update (`forbid-bootstrap-scope-expansion`). Direct outputs beneath `coverage-change-root` (e.g., for pytest-cov: `COVERAGE_FILE=<coverage-change-root>/.coverage`, `pytest --cov=<resolved-production-source> --cov-report=xml:<coverage-change-root>/coverage.xml --cov-report=html:<coverage-change-root>/htmlcov`, using target shell syntax). Recapture fingerprints and run a `fresh baseline after bootstrap`; on failure restore only provenance-proven paths or enter `BLOCKED`.

## Phase 3: Fresh baseline & failure triage

Run official full scope (threshold disabled only if needed to measure sub-target baseline while preserving population), then parse exact counters with `fp.mjs ledger coverage-parse`. Record command, exit code, environment, current HEAD/fingerprints, exact `numerator`/`denominator`/percentage, test counts (collected/passed/failed/xfailed/skipped), report paths, and top missing elements. If only a rounded percentage exists without exact counters, record `CANNOT_VERIFY`.

On baseline failures enter `TRIAGING`: reproduce narrowest node, classify failure cause, do not start broad batches until dispositions exist. Production defects remain outside coverage-only writes (record issue & `BLOCKED` unless user opens a production-fix scope). Managed xfail requires one reproducible known production defect, `one issue`, narrow test, explicit reason, and strict mode (`forbid-bulk-skip-xfail`, never `strict=False`).

## Phase 4–5: Rank gaps & Owner-batch RED/GREEN loop

Rank gaps by `expected coverable elements * behavior risk/value * isolation confidence / test cost` (prefer pure logic, validation/error branches, services before DB/async/network/UI; patch where looked up). `local coverage` and `theoretical upper bound` never prove repo-wide completion.

Per `owner batch` (`.fp-coverage/batches/<batch-id>.md`):
1. Record target, fingerprints, last fresh full result, selected gaps, and rationale.
2. Run narrowest gate RED → write behavior tests with externally observable assertions (mocks secondary) → target GREEN → owner suite GREEN.
3. Check failures, unexpected skips, strict xfails/XPASS, warnings, order pollution, and protected paths/declared outputs vs pre-run fingerprints.
4. Update batch evidence, related `COV-ISSUE-*`, and bounded `progress.md`.

Run a `periodic full refresh` after material progress, external edits/HEAD changes, or before citing a prior full result.

## Evidence routing, code issues, and recovery

Any source/test/config/dep/command/env/HEAD/unexplained-worktree change invalidates affected evidence. Keep one file per responsibility (`.fp-coverage/contract.md`, `.fp-coverage/baselines/<run-id>.md`, `.fp-coverage/batches/<batch-id>.md`, `.fp-coverage/verifications/<run-id>.md`, bounded `.fp-coverage/progress.md`); never overwrite failed attempts. On resume read `progress.md` first, then only referenced contract, latest fresh evidence, active batch, and `issues.md`.

### Unit-test-discovered code issues

`unit-test-discovered-code-issues-only`: lazily create `issues.md` (load `${CLAUDE_PLUGIN_ROOT}/skills/fp-coverage/issues-template.md` on first qualifying `production-code` or `test-code` defect only; allocate `COV-ISSUE-NNN` via `fp.mjs ledger next-id --prefix COV-ISSUE`). Never log env/dep/config/uncovered-line items here. Status: `OPEN | RESOLVED | EXTERNALIZED | ACCEPTED_RISK | INVALID`; `Developer review: PENDING | REVIEWED` (only an explicit developer decision may set `REVIEWED`). Retain invalid findings as `INVALID`. `OPEN + Blocking: YES` blocks completion.

## Test side effects & Final verification

After each command classify changes and check protected paths; restore only paths proven unchanged before and changed by that run; preserve unknown changes and enter `BLOCKED`. Never run `git reset --hard`, `git clean`, broad `git restore .`, stash, or unapproved snapshot updates.

Enter `FINAL_VERIFYING` and run a fresh official full suite + `fp.mjs ledger coverage-parse`. `COMPLETE` requires ALL predicates simultaneously:

```text
full_command_exit_code == 0
AND exact_coverage >= target
AND ordinary_failures == 0
AND unexpected_skips == 0
AND every_managed_xfail_is_strict_and_has_one_issue
AND coverage_scope_and_config_match_frozen_baseline
AND protected_paths_have_no_unexplained_diff
AND evidence_matches_current_HEAD_and_worktree
AND every_blocking_code_issue_has_valid_disposition
AND final_report_references_fresh_final_verification
```

`final-report-only-at-completion-boundary`: prove all technical predicates first while in `FINAL_VERIFYING`, then load `${CLAUDE_PLUGIN_ROOT}/skills/fp-coverage/final-report-template.md`, generate `final-report.md` linking that fresh verification, validate fields, and only then transition to `COMPLETE`. Never write `final-report.md` while `BLOCKED`, `CANNOT_VERIFY`, `ITERATING`, or interrupted. Do not accept `stale historical report`, rounded display, `local coverage`, or `theoretical upper bound`.

## Forbidden shortcuts & CodeGraph lifecycle

Reject `forbid-expand-omit-exclude`, `forbid-shrink-source-include`, `forbid-disable-branch`, `forbid-change-metric`, `forbid-bulk-skip-xfail`, `strict=False`, mock-only tests, root coverage outputs (`forbid-project-root-coverage-output`), broad worktree cleanups, and unauthorized production/dep/git mutations.

CodeGraph follows `${CLAUDE_PLUGIN_ROOT}/skills/_shared/codegraph.md` (`MCP -> CLI -> native search`, navigation hints only). The first test/source/config write marks the graph `dirty-after-write`; from then on, `never query a dirty graph` and use current native search. If `.codegraph/` existed before writes, run at most one `codegraph sync <project-root> --quiet` (`post-write-sync`) before user-visible return (`must not block completion`).

## Output contract

Each checkpoint reports in order: (1) state & batch, (2) frozen metric & target, (3) fresh exact counters, (4) test counts & exit code, (5) changed/protected paths & side effects, (6) issues/strict xfails/blockers, (7) freshness status, (8) next batch or exact final-gate gap. Lead with `BLOCKED`, `CANNOT_VERIFY`, or active state unless every `COMPLETE` predicate is proven.
