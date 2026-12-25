---
name: fp-final-review
description: Use when performing a final whole-branch review of an implemented FeaturePilot change before archive or merge, especially after fp-execute finishes and the reviewer must verify proposal, design, tasks, progress ledger, validation evidence, and branch diff without editing files.
---
## FeaturePilot workspace and information layer

插件资源锚定、`${CLAUDE_PLUGIN_ROOT}` 路径映射、共享 `fp.mjs` 脚本与缺失即停止规则见 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md`；不要在消费者项目中搜索 `skills/**`。

Read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md`, `${CLAUDE_PLUGIN_ROOT}/skills/_shared/artifact-layout.md`, and `${CLAUDE_PLUGIN_ROOT}/skills/fp-final-review/final-review-contract.md` once before acting.
Read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/ui-e2e-contract.md` once before reviewing UI-bearing work; it owns the staged UI/E2E lifecycle, zero-mock rule, coverage matrix, and non-waivable archive boundary.
Apply the shared `Process document language` contract when writing the report (without altering exact `PASS`, `PASS_WITH_NOTES`, `FAIL`, or `BLOCKED` semantics).
---

# FeaturePilot Final Whole-Branch Review

`fp-final-review` is the self-contained, read-only final reviewer for a completed FeaturePilot change across the whole branch. It writes only the final review report under `.fp-execute/reviews/`.

## Deterministic CLI helpers (run first)

```text
node "<plugin-root>/skills/_shared/scripts/fp.mjs" artifact validate --change <change-dir> --mode Consumer
node "<plugin-root>/skills/_shared/scripts/fp.mjs" review verify-dispatch --phase <reviewPhase> --change <change-dir> --target-head <reviewedTargetHead> --package-parent <packageParentHead> [--dispatch-head <dispatchHead>]
node "<plugin-root>/skills/_shared/scripts/fp.mjs" review scope-inventory --change <change-dir> --base <baseRef> --head <headRef>
node "<plugin-root>/skills/_shared/scripts/fp.mjs" review progress-state --change <change-dir>
node "<plugin-root>/skills/_shared/scripts/fp.mjs" ui-verify check-evidence --change <change-dir>
node "<plugin-root>/skills/_shared/scripts/fp.mjs" ui-verify scan-mocks --root <project-root> --paths <e2e-test-paths>
```

Use exit code `2` as a blocking gate signal; if `node` is unavailable, run the read-only git/file checks manually without installing Node.js.

## Read-Only Reviewer Contract

- **Allowed:** read files, search code, inspect git history/diff, run proven read-only `SAFE` verification commands, and create only `.fp-execute/reviews/YYYYMMDD-HHMM-final-review.md`.
- **Forbidden:** editing code/tests/artifacts/checkboxes/progress/git history, running `git add`/`commit`/`reset`/`rebase`, write-mode formatters, migrations, snapshot updates, autofix, or DB mutations. Skip mutating commands and record why. No auto-fix or auto-retry.

## Inputs

Accept `slug`, `baseRef` (fallback order: `Base SHA` in `.fp-execute/progress.md`, `origin/master`, `origin/main`, `master`, `main`), `headRef` (default `HEAD`), `reviewDepth` (`standard` | `strict`), `focus`, plus bounded SDD state: `reviewScopeId`, `reviewAttempt` (`1..3`), `maxReviewAttempts=3`, `priorReviewPath`, `priorFindingDispositions`, `finalReviewPackage`, `lastReviewedHead`, `reviewedTargetHead`, `packageParentHead`, `evidenceCommitHead`, `dispatchHead`, `reviewPhase` (`pending-dispatch` | `review-completed` | `result-committed` | `fixing` | `complete` | `N/A-direct`).

- **Direct mode** (orchestration inputs absent): creates one independent final scope, attempt 1 with `maxReviewAttempts=3`, `reviewPhase=N/A-direct`, `reviewedTargetHead=dispatchHead=HEAD`, `packageParentHead=HEAD`, `evidenceCommitHead=N/A`; does not auto-fix and does not auto-retry.
- **SDD mode**: `headRef resolves to reviewedTargetHead`; reject attempt outside `1..3`, missing prior state on attempt 2/3, changed `reviewScopeId`, or identity mismatch. Package intentionally contains `POST_COMMIT_EXTERNAL` for `evidenceCommitHead`/`dispatchHead`. Never reset the counter; attempt 4 is invalid.
- If `slug` is missing, list `fp-docs/changes/` (auto-select if unique, else ask); if `baseRef` is undetermined, ask.

## Shared canonical artifact resolution & Blocking structural validity gate

Run `fp.mjs artifact validate --change <change-dir> --mode Consumer`. Resolve canonical-first Consumer pairs (detect both alternatives before reading either: `prd.md`/`prd/00-index.md`, `proposal.md`/`proposal/00-index.md`, `design/backend.md`/`design/backend/00-index.md`, `design/frontend.md`/`design/frontend/00-index.md`, `tasks/plan-backend.md`/`tasks/backend/00-index.md`, `tasks/plan-frontend.md`/`tasks/frontend/00-index.md`; split `00-index.md` parsed in manifest order; Producer outputs one canonical form; only `tasks`-kind fragments hold executable checkboxes with one unique task owner per ID; `tasks/00-overview.md` exists exactly when both backend and frontend plans exist; A single-end plan never has an overview; recompute derived totals from task-owner files). Only read a small plan file when its split directory is absent.

Any structural rejection from `${CLAUDE_PLUGIN_ROOT}/skills/_shared/artifact-layout.md` makes `PASS` and `PASS_WITH_NOTES` impossible (`BLOCKED` if resolution is untrustworthy, `FAIL` if concrete structural conflict): missing split index, missing manifest fragment, unindexed fragment, file-plus-directory conflict, historical path, duplicate content owner, duplicate task owner/ID/checkbox, invalid manifest Kind, forbidden checkbox location, invalid overview/invalid overview reference, missing task reference, dependency cycle, or size-limit violation (>500 lines / 30,000 chars). Record rejected paths and continue collecting findings when safe.

## Required Reads

Read: `fp-docs/manifest.md` + relevant settings/facts (`N/A` when absent), complete resolved PRD/proposal/design/task-owner files, `.fp-execute/progress.md`, task reviews, planned UI/E2E/Visual/Figma artifacts (`figma-preservation.md`, `figma-capabilities.md`, `manifest.md`, `*-figma-review.md`, `coverage-matrix.md`), `finalReviewPackage`/`priorReviewPath`, and project constraints (`CLAUDE.md`/`AGENTS.md`). Build initial owner inventory from selected change canonical artifacts before any sibling lookup; do not bulk-read sibling changes. Inspect branch state via `fp.mjs review scope-inventory` and read-only `git status --short`, `git rev-parse`, `git merge-base`, `git log`, `git diff --stat`, targeted `git diff` (do not paste full diffs in chat).

## Bounded Attempt Evidence & SDD Dispatch / Phase-aware Resume

Attempt 1 establishes complete baseline evidence (`merge-base..reviewedTargetHead`). Attempts 2/3 collect logical `lastReviewedHead..HEAD`, persist and review immutable `lastReviewedHead..<reviewedTargetHead>`, unresolved findings, and affected contracts/tests/package/ledger. On every attempt rerun exactly: `canonical structure`, `snapshot/working-tree`, `scope/out-of-scope`, `task ownership/dependencies`, `evidence freshness`, `command safety`.

Run `fp.mjs review verify-dispatch` to enforce SDD `reviewPhase` invariants (direct mode uses `N/A-direct` and skips SDD assertions):
- `pending-dispatch`: current clean HEAD is the unique direct child of packageParentHead; resolve `evidenceCommitHead=dispatchHead=current HEAD` (`evidenceCommitHead == dispatchHead == current git HEAD`), verify `git rev-parse <dispatchHead>^`, `git rev-list --count <packageParentHead>..<dispatchHead>`, and `git diff --name-only <packageParentHead>..<dispatchHead>` prove `packageParentHead == reviewedTargetHead`, `dispatchHead^ == packageParentHead`, `rev-list --count packageParentHead..dispatchHead == 1`, only allowed evidence paths (allowed package/pending-ledger paths) in `reviewedTargetHead..dispatchHead`, product source unchanged, and dispatch tree clean; else `BLOCKED`.
- `review-completed`: historical dispatchHead remains the current committed HEAD; only final report/result-ledger paths may be uncommitted; persist the result before advancing.
- `result-committed` / `fixing` / `complete`: must not set dispatchHead=current HEAD; verify dispatchHead is an ancestor of current HEAD, re-check `dispatchHead^ == packageParentHead`, 1-commit allowed delta, and verify successors after dispatchHead (`git diff --name-only <dispatchHead>..HEAD`) stay within phase-allowed result evidence/fix paths (else `BLOCKED`). The result commit records the prior dispatchHead and does not record its own SHA.

## Review Procedure

### 1. State, Input & Information-layer Process Validation

Verify valid proposal, implementation evidence, checkbox/ledger/commit/file consistency, single task owner, acyclic two-end overview, and known working-tree state (dirty working tree cannot emit `PASS`). In SDD mode verify `packageParentHead == reviewedTargetHead` and dispatch checks above; in direct mode require `reviewedTargetHead=dispatchHead=HEAD` and `evidenceCommitHead=N/A`.

Review information-layer process compliance: verify `dynamic brief/package sources` (`static handoff absence is not a blocker`), resolved relevant unknowns, and that stale intel or legacy hints were never treated as current proof.

### 2. FeaturePilot Coverage Review

Check every proposal `What Changes`/`Capabilities`/`Out of Scope`, backend/frontend design contracts, and task-owner completion, marking `Covered | Partial | Missing | Violated | N/A` with evidence. For Figma-derived UI scope also cover: Every required `FIGCAP-*` (source, owner, browser-observable result), Every core `PRES-*` (before/after replay or approved exception), Figma-only UI source (prototype is `FUNCTION_SCOPE_ONLY` without trustworthy Figma), and explicit browser capability (installation is never inferred).

### 2.1 Visual Evidence Gate

Run `fp.mjs ui-verify check-evidence` (and `check-reuse` for retained PASS). Verify each planned Case ID's `.fp-execute/visual/<task-id>/<case-id>/manifest.md`, provenance, and replay tool (no silent install or global pixel threshold). Record `Visual evidence: PASS | FAIL | CANNOT_VERIFY` (core source/runtime missing is `CANNOT_VERIFY` blocker; attempt 3 allows review debt only for reproducible non-core cosmetic differences).

Record `Figma Completion Status: COMPLETE | INCOMPLETE | BLOCKED`. For Figma-derived UI scope, any required `FIGCAP-*`, core `PRES-*`, or core visual Case that is `INCOMPLETE`, `CANNOT_VERIFY`, `FAIL`, or `BLOCKED` makes the final verdict `FAIL` or `BLOCKED`; it cannot become `PASS`, `PASS_WITH_NOTES`, review debt, a manual approval, or a waived check.

Provenance: reference.png -> approved Figma/static design source; current.png -> real target runtime.
Local runtime screenshot must not replace reference.png. current.png requires stable data and stable environment. Optional diff/missing diff explanation must not hide absent core source/runtime evidence.
Evidence channels: browser interaction evidence is separate from screenshot evidence; browser interaction evidence must exercise approved states, and screenshot evidence must record case artifacts.

### 2.2 UI/E2E Gate

Apply the shared UI/E2E contract. Emit `UI Case Inventory / N/A Reconciliation` reconciling task-owner `Files`/task text, frontend design Visual Checks, Figma `FIGCAP-*`/`PRES-*`, and mapped-current/shared/unowned frontend diff against the reviewed target snapshot; every UI-bearing source maps to Task ID + Case ID + Delivery Contract (omitted source is `FAIL`/`BLOCKED`; `N/A` is valid only when there are zero UI-bearing sources, no Figma UI scope, no mapped-current or unowned frontend diff, and snapshot-covered evidence).

Resolve each UI case by `Task ID + Case ID` (referencing Visual Evidence without duplicating visual fields), verify `UI Delivery Level` and required vs actual stage, and check `.fp-execute/e2e/<task-id>/<case-id>/coverage-matrix.md` via `fp.mjs ui-verify check-evidence` & `scan-mocks`:
- `static-only`: must reach `VISUAL_REVIEW_PASS` with `E2E Applicability: N/A` and an evidence-backed reason.
- `interactive` / `business-flow`: every required interactive and business-flow case must reach `FRONTEND_E2E_PASS` with real browser evidence and coverage matrix; `business-flow` must also prove real core API, `Mocked Core API: false`, real persistence/permission result, and cleanup.
- Zero-mock rule: any `page.route`/route, intercept, MSW, Cypress stub, fixture JSON, hard-coded API data, mock module, frontend store/localStorage business-data injection, database seed, or direct backend/API write that bypasses the UI is a mock violation and blocks the gate with `FAIL` or `BLOCKED`.

Emit `UI/E2E Gate: PASS | N/A | FAIL | BLOCKED`. Any core UI/E2E gap, mock violation, unsafe unverified / missing required E2E matrix or evidence, or `BLOCKED` status causes `FAIL` or `BLOCKED` and cannot be converted into `PASS`, `PASS_WITH_NOTES`, review debt, a manual approval, or a waived check.

### 3. Scope Matrix & Bounded Owner Discovery

Run `fp.mjs review scope-inventory --change <change-dir> --base <baseRef> --head <headRef>` to build the complete branch inventory (`Declared path/contract`, `Observed diff path`, `Mapping`, `Classification`, `Relevant change owner`, `Evidence`) from selected change canonical artifacts (`declared`, `observed`, `mapped`, `unmapped`, `missing`):
- `mapped-current`: proven owner is the selected change; it affects the current verdict.
- `cross-change-only`: explicit proven artifact/owner evidence proves another change owns it and it does not support the current change; retain in branch inventory/counts, excluded from the current change verdict. If owner evidence is insufficient or cannot be proven, classify `unowned/unmapped`.
- `shared`: review against each relevant change contract; selected-change defects affect the current verdict.
- `unowned/unmapped`: record a scope finding that affects the current verdict; never silently exclude.

First review the complete branch inventory, then issue the selected change + shared + unowned risk verdict. For selected-unmapped observed paths, derive the exact normalized path and run one bounded lookup across sibling active changes under `fp-docs/changes/` (do not search archive/history; must not bulk-read all changes; search only canonical task-owner `Files`/scope entries and evidence package/ledger Scope Matrix; resolve matched candidate change canonical-first and read minimal proposal/design/task-owner excerpts + relevant contract excerpts; default lookup budget: 1 search, ≤8 candidate changes; if lookup budget or owner evidence is insufficient/cannot be proven → `unowned/unmapped`). Record `Owner Discovery Evidence` (`Path | Candidate lookup | Canonical owner proof | Resolved owners | Classification`).

### 4. Whole-Branch Diff Review

Inspect backend (models/migrations/services/APIs/permissions/tenant/errors), frontend (framework/components/routes/state/tokens/Visual Checks), cross-end contracts, tests, engineering-quality comments/complexity, and production readiness across the branch diff.

### 5. Command Safety and Verification

Classify every command `SAFE`, `UNSAFE`, or `UNKNOWN` after inspecting its script/wrapper/config. Run only proven read-only `SAFE` variants. `--fix`, `--write`, snapshot update, migration, seed, formatter, generator, cache, coverage, dist, unknown wrapper, service startup, database mutation, and external mutation are `UNSAFE`/`UNKNOWN` and must not run (`SKIPPED` with evidence gap). Record command, result (`PASS | FAIL | SKIPPED`), and output/reason.

### 6. CodeGraph Candidate Verification

When `.codegraph/` is healthy per `${CLAUDE_PLUGIN_ROOT}/skills/_shared/codegraph.md`, CodeGraph `explore`, `impact`, and `affected` helpers return candidates only; verify every adopted candidate against current source, current diff, native search, tests, or command output. On missing/stale/dirty/unavailable graph, fallback to native search; CodeGraph failure must not block review.

## Severity Rubric & Final Verdict

- `Critical`: data loss, security/tenant/permission bypass, production crash, irreversible migration failure, core goal unusable (always `FAIL`).
- `High`: major missing behavior, incompatible contract, broken permission/migration, mandatory `engineering-quality` violation (normally `FAIL`).
- `Medium`: partial secondary requirement, wrong boundary, incomplete UI state, insufficient tests, ledger mismatch (`PASS_WITH_NOTES` or `FAIL`).
- `Low`: minor maintainability/doc/cosmetic issue (does not block alone).

Each finding keeps a stable ID, severity, title, `path:line`/command evidence, failure scenario, source requirement, and fix direction.

Choose one verdict for mapped-current + shared + missing + unowned risk:
- `PASS`: structural gate passed, no Critical/High/Medium findings, clean working tree, verification passed, full coverage.
- `PASS_WITH_NOTES`: structural gate passed, no Critical/High, clean working tree, core verification passed.
- `FAIL`: resolvable structural rejection, Critical/High finding, blocking Medium, failed verification, dirty tree, Out of Scope implemented, or missing core scope.
- `BLOCKED`: untrustworthy resolution or unavailable required inputs/diff/safe verification.

At Attempt 3, mapped non-blocking findings may become non-blocking debt; main-flow blockers remain blocked. If `UI/E2E Gate` is `FAIL` or `BLOCKED`, final verdict must be `FAIL` or `BLOCKED` (`PASS` and `PASS_WITH_NOTES` are forbidden).

## Output Location & Completion Response

Load `${CLAUDE_PLUGIN_ROOT}/skills/fp-final-review/final-review-template.md` immediately before writing exactly one report to `fp-docs/changes/<slug>/.fp-execute/reviews/YYYYMMDD-HHMM-final-review.md` (or `.fp-execute/reviews/YYYYMMDD-HHMM-final-review.md` if outside `fp-docs/changes/`). Respond concisely with: report path, final verdict, finding counts by severity, verification summary, and blocking items before archive.
