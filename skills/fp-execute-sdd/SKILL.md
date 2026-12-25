---
name: fp-execute-sdd
description: Use when a user explicitly requests fp-execute-sdd for a confirmed FeaturePilot plan, or resumes an existing SDD execution recorded in progress.md.
---
## FeaturePilot workspace and information layer

插件资源锚定、`${CLAUDE_PLUGIN_ROOT}` 路径映射、共享 `fp.mjs` 脚本与缺失即停止规则见 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md`；不要在消费者项目中搜索 `skills/**`。

Read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md` once before acting. Read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/artifact-layout.md` once before resolving execution inputs.
Read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/ui-e2e-contract.md` once before executing UI-bearing work; it owns delivery levels, allowed lifecycle paths, real-E2E evidence, zero-mock rules, coverage status semantics, customer-selected browser capability, retry, and non-waivable blocking.
For a new frontend module, frontend refactor, or new frontend source files, read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/frontend-reuse-contract.md` once; pass its plugin path, reuse owner/decisions, directory responsibilities, Plan confirmation source and writable paths through the existing brief; collect structural changes back into Plan.
Before dispatching an implementer or fixer, resolve `${CLAUDE_PLUGIN_ROOT}/skills/_shared/ub-mode.md` and `${CLAUDE_PLUGIN_ROOT}/skills/_shared/engineering-quality.md` and pass their absolute paths to workers.
If `<project-root>/.codegraph/` exists, read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/codegraph.md` once and preserve its write-invalidation contract across controller and workers.
---

# FeaturePilot Subagent-Driven Execute

`fp-execute-sdd` executes an approved FeaturePilot change with Subagent-Driven Development: **No parallel implementers (implementers are serial), reviewers are per task, every review scope is capped (max 3), the unique task-owner checkbox owns planned completion, and the ledger is recovery evidence.**

## Deterministic CLI helpers (run first)

```text
node "<plugin-root>/skills/_shared/scripts/fp.mjs" artifact validate --change <change-dir> --mode Consumer
node "<plugin-root>/skills/_shared/scripts/fp.mjs" artifact next-task --change <change-dir>
node "<plugin-root>/skills/_shared/scripts/fp.mjs" artifact sync-overview --change <change-dir> [--apply]
node "<plugin-root>/skills/_shared/scripts/fp.mjs" review progress-state --change <change-dir>
node "<plugin-root>/skills/_shared/scripts/fp.mjs" review visual-decision --planned <bool> --core-trustworthy <bool> --verdict <PASS|FAIL|CANNOT_VERIFY> --attempt <1-3> --cosmetic <bool>
node "<plugin-root>/skills/_shared/scripts/fp.mjs" review verify-dispatch --phase <phase> --change <change-dir> --target-head <sha> --package-parent <sha> [--dispatch-head <sha>]
node "<plugin-root>/skills/_shared/scripts/fp.mjs" review scope-inventory --change <change-dir> --base <baseRef> --head <targetHead>
node "<plugin-root>/skills/_shared/scripts/fp.mjs" ui-verify check-evidence --change <change-dir>
```

Use exit code `2` as a blocking failure; if `node` is unavailable, apply the shared contracts manually without installing Node.js.

## SDD Continuation Mode

Before dispatching the first implementer, exactly one SDD continuation mode must be selected explicitly by the user or restored from `progress.md` (never infer from task count, complexity, or risk).

- **Step-confirmation SDD**: complete one task (implement → review/fix → checkbox → derived overview → ledger), report evidence, and wait for explicit user confirmation before dispatching the next task.
- **Automatic-continuation SDD**: run the same per-task cycle; per-task reports are progress updates, not return points, so immediately select and dispatch the next eligible task in the same run until all tasks and final review complete. Pause only for genuine blockers (plan conflict, unresolved decision, implementer `BLOCKED`/`NEEDS_CONTEXT`, or main-flow blocker remaining after attempt 3).

Self-contained templates in `skills/fp-execute-sdd/`: `task-brief-template.md`, `implementer-prompt.md`, `visual-reviewer-prompt.md`, `e2e-verifier-prompt.md`, `task-reviewer-prompt.md`, `fix-prompt.md`, `review-package-template.md`.

## When to Use

Explicit SDD intent is the invocation gate; complexity is decision context only. Use only when the user explicitly requests `fp-execute-sdd`/SDD for a confirmed plan or resumes valid SDD `progress.md`. Do not use for `fp-quick`, unapproved plans, vague plans, or parallel implementers writing the same worktree.

## Shared canonical artifact resolution

Run `fp.mjs artifact validate --change <change-dir> --mode Consumer` before preflight, briefing, or task selection. Follow canonical-first Consumer resolution from `${CLAUDE_PLUGIN_ROOT}/skills/_shared/artifact-layout.md` (detect both alternatives before reading either: `prd.md`/`prd/00-index.md`, `proposal.md`/`proposal/00-index.md`, `design/backend.md`/`design/backend/00-index.md`, `design/frontend.md`/`design/frontend/00-index.md`, `tasks/plan-backend.md`/`tasks/backend/00-index.md`, `tasks/plan-frontend.md`/`tasks/frontend/00-index.md`): Producer outputs one canonical form; Consumer rejects indexless split, historical paths, dual forms, unindexed fragment, forbidden checkboxes, duplicate IDs/checkboxes, missing references, or cycles as structural conflict (no read-only compatibility). Parse split `00-index.md` in manifest order; only manifest Kind=`tasks` rows create `tasks`-kind task-owner files with one unique task owner per stable ID/checkbox. `tasks/00-overview.md` exists exactly when both backend and frontend plans exist; A single-end plan never has an overview; recompute derived overview progress counts from owner checkboxes (`fp.mjs artifact sync-overview --apply`). Only when an end's split directory is absent may the Consumer read its small plan file.

## Inputs & Information-layer preflight

Read resolved PRD/proposal/design/task files, matching `UI/E2E Delivery Contract` + `Visual Evidence Manifest` rows, project constraints (`CLAUDE.md`/`AGENTS.md`), and `.fp-execute/progress.md` (via `fp.mjs review progress-state`). Stop if no task-owner file exists.

Assemble `dynamic task context` from `fp-docs/manifest.md` (when present), relevant settings, optional `intel/project-facts.md`, active change artifacts, current source/config, and CodeGraph/native-search candidates. Record absent optional sources as `N/A`; `static handoff absence is not a blocker`. Check manifest-listed `intel/unknowns.md`/`decisions.md` (and legacy compatibility hints as non-authoritative only). Stop on any unresolved Unknown affecting scope, interfaces, permissions, data safety, or UI acceptance; revalidate referenced paths against current source.

## State Directory & Controller Responsibilities

Maintain `fp-docs/changes/<slug>/.fp-execute/{progress.md, briefs/, reports/, reviews/, packages/}` (never under `.git/`).

Controller loop:
1. Run Pre-flight Plan Review (check scope agreement, `Global Constraints`, `Files`/`Reasoning`/`Interfaces`/TDD steps, acyclic `Depends on` via `fp.mjs artifact validate`, matching backend/frontend contracts, no placeholders like `TBD`/`TODO`/`按需处理`/`run tests`, no unresolved Unknown). Pause on conflicts with `file:line`.
2. Select next task via `fp.mjs artifact next-task`.
3. Write `.fp-execute/briefs/<task-id>-brief.md` using `task-brief-template.md` (full task text, `Global Constraints`, resolved absolute paths of `engineering-quality.md`, `ub-mode.md`, applicable code standards, proposal/design excerpts, prior interfaces, exact allowed paths, TDD commands, commit rules, scope exclusions, plus planned Visual Evidence Manifest & UI/E2E Delivery Contract rows).
4. Dispatch one fresh serial implementer (`implementer-prompt.md`); wait for `.fp-execute/reports/<task-id>-report.md` and status (`DONE | DONE_WITH_CONCERNS | NEEDS_CONTEXT | BLOCKED`). Never implement product code inline.
5. For UI-bearing cases, run fresh `visual-reviewer` after `STATIC_UI_READY` and independent `e2e-verifier` after `VISUAL_REVIEW_PASS` (see `UI/E2E Delivery Gate`).
6. Build `.fp-execute/packages/<task-id>-review-package.md` (`review-package-template.md`) with brief/report paths, base..head SHA, commit list, diff, test/visual/E2E evidence (never paste large diffs in chat).
7. Dispatch one fresh read-only `task-reviewer` (`task-reviewer-prompt.md`) → `.fp-execute/reviews/<task-id>-review.md`.
8. Run bounded serial review/fix loop (max 3 reviews per scope).
9. Reconcile unique owner checkbox, sync two-end overview (`fp.mjs artifact sync-overview --apply`), update ledger, then branch by continuation mode (`step-confirmation` waits; `automatic-continuation` immediately dispatches next task).

## Progress Ledger

`progress.md` is an append-only recovery/evidence log, not a second completion authority. Run `fp.mjs review progress-state --change <change-dir>` before task selection and on resume.

Minimum format:
```markdown
# fp-execute-sdd progress
Change: <slug>
Execution strategy: SDD
SDD continuation mode: step-confirmation | automatic-continuation
Base SHA: <sha>
Plan files:
- <canonical entrypoints and manifest-ordered fragments>
## Completed Evidence
- <task-id>; owner <task-owner-path>; checkbox reconciled; commits <base>..<head>; tests `<commands>`; review <review-path>
## In Progress / ## Blocked / ## Minor Findings / ## Review Debt
- None
## Final Review Scope
- reviewScopeId: N/A | reviewAttempt: 0 | maxReviewAttempts=3 | priorReviewPath: N/A | priorFindingDispositions: N/A | finalReviewPackage: .fp-execute/packages/final-review-package.md | lastReviewedHead: N/A | reviewedTargetHead: N/A | packageParentHead: N/A | evidenceCommitHead: N/A | dispatchHead: N/A | reviewPhase: pending-dispatch | review-completed | result-committed | fixing | complete
## Events
- <ISO time> review_attempt scope=<reviewScopeId> task=<task-id> attempt=1/3 head=<sha> verdict=PASS critical=0 important=0 minor=0 review=<review-path>
```

Ledger rules:
- Persist `Execution strategy: SDD` and one valid `SDD continuation mode:` (`step-confirmation` or `automatic-continuation`). Reuse on resume; ask if missing/conflicting; Never silently switch modes.
- Unique owner checkbox beats ledger; on mismatch reconcile via owner file, git, tests, and review before continuing.
- For each UI case, record its delivery level, current lifecycle stage, manifest reference, independent visual-review path/verdict, separate `visualAttempt`, E2E attempt count, task-review attempt, E2E evidence root, coverage-matrix result, cleanup, and any `BLOCKED` rationale in progress/review package evidence only; do not copy Visual Evidence Manifest fields or replace the unique task-owner checkbox as the sole completion authority.
- Persist one stable reviewScopeId before attempt 1; restore recorded attempt on resume. A new reviewer, new commit, new session, or new finding never resets `reviewAttempt`. Record `review_attempt` events with exact findings & disposition.

Use stable task IDs (`backend-001`, `frontend-003`) from owner checkboxes; append fix attempts as `-fix-<n>` inside `.fp-execute/reports/<task-id>-report.md`.

## Visual Evidence Contract

Carry each planned Case ID's `Visual Evidence Manifest` (root `.fp-execute/visual/<task-id>/<case-id>/{manifest.md, reference.png, current.png, [diff.png]}`) through plan, brief, report, package, review, progress, and final review, along with `FIGCAP-*` / `PRES-*` evidence when declared (visual `PASS` never overrides a capability non-pass or preservation non-pass). Required fields: Approved design source/Figma node + revision/time, Frame/variant, variables/Auto Layout/assets, Runtime route, Scenario/state, Viewport, DPR, Locale, Theme, Deterministic non-sensitive fixture, Reference/Current/Diff paths, Mask, Acceptance rule, Command/tool, Failure class. Use customer-selected usable browser capability only; never silently install dependencies, alter lockfiles/tsconfig, auto-create `.figma.ts`, or hardcode global pixel thresholds. Core visual acceptance without trustworthy source or runtime is `CANNOT_VERIFY` (main-flow blocker, never review debt); at attempt 3 only reproducible non-core cosmetic differences may become review debt.

Provenance: reference.png -> approved Figma/static design source; current.png -> real target runtime.
Local runtime screenshot must not replace reference.png. current.png requires stable data and stable environment. Optional diff/missing diff explanation must not hide absent core source/runtime evidence.
Evidence channels: browser interaction evidence is separate from screenshot evidence; browser interaction evidence must exercise approved states, and screenshot evidence must record case artifacts.

## UI/E2E Delivery Gate

For a UI-bearing task, resolve the matching `UI/E2E Delivery Contract` and `Visual Evidence Manifest` by stable `Task ID + Case ID` from the canonical frontend plan. Link the manifest by reference only: visual provenance, Figma mapping, viewport/fixture, reference/current/diff, mask, visual acceptance, and visual command remain Visual Evidence Manifest fields.

The controller records `SOURCE_READY` from the source-derived condition/requirement, route, and real account/role; then `STATIC_UI_READY`. It may record `VISUAL_REVIEW_PASS` only from the persisted verdict of the fresh visual reviewer below; the controller and implementer never issue that verdict.

After `STATIC_UI_READY` and before any E2E verifier launch, dispatch one fresh independent `visual-reviewer` using `${CLAUDE_PLUGIN_ROOT}/skills/fp-execute-sdd/visual-reviewer-prompt.md`. Persist its case-level review under `.fp-execute/reviews/<task-id>-<case-id>-visual-review-<visual-attempt>.md`; only its `VISUAL_REVIEW_PASS` verdict may advance the case.

For each Task ID + Case ID, persist `visualAttempt` separately from task-review `reviewAttempt` and `reviewScopeId`; initialize it to 0, increment exactly once immediately before each visual-review dispatch, allow dispatched values 1..3 only, and never consume a task-review attempt.

Before E2E launch and again at task review, verify the original review/artifact hashes and current input binding under `${CLAUDE_PLUGIN_ROOT}/skills/_shared/visual-review-reuse.md`; HEAD equality alone is neither required nor sufficient for retention. Failed retention at `visualAttempt` 1 or 2 returns the case to `STATIC_UI_READY` and requires the next `visualAttempt`, while failed retention at `visualAttempt` 3 is `BLOCKED` and forbids a fourth dispatch. Revalidation never issues a new PASS or resets counters.
- `static-only` may proceed from `VISUAL_REVIEW_PASS` to final review only with the evidence-backed `E2E Applicability: N/A` record; it must not enter `INTERACTION_READY` or `FRONTEND_E2E_PASS`.
- `interactive` and `business-flow` must progress `VISUAL_REVIEW_PASS -> INTERACTION_READY -> FRONTEND_E2E_PASS` with independent real-browser E2E evidence; required E2E cannot be skipped, manually waived, or satisfied by a screenshot.

Before every required E2E verifier launch, the controller must place the exact `Browser capability`, `Customer approval / choice`, `Allowed real E2E test paths and scope`, and `Runner/config status` in the matching Task ID + Case ID brief UI/E2E record. If any value is missing, unresolved, unavailable, or outside the approved task scope, record `BLOCKED` and do not dispatch the verifier.

For every required E2E case, dispatch one fresh independent `e2e-verifier` using `${CLAUDE_PLUGIN_ROOT}/skills/fp-execute-sdd/e2e-verifier-prompt.md`. The implementer may prepare `INTERACTION_READY` but must never self-confirm `FRONTEND_E2E_PASS`; the verifier runs only the real browser UI and records case evidence.

For `business-flow`, carry the shared Business Workflow Closure definition/owner into the brief and verifier; require isolated actors, stage-bound request/response/resource continuity, terminal re-entry proof, and cleanup in the existing E2E result. A retained visual PASS does not inherit a prior E2E result.

The task reviewer must verify both the existing visual evidence and the independent E2E verifier evidence; a screenshot is never a substitute for E2E, and a visual/E2E core gap or mock violation cannot be `PASS_WITH_NOTES`, review debt, or a manual waiver.

Any required lifecycle/E2E/coverage/cleanup/mock failure consumes the bounded diagnostic retry: attempt 1 or 2 returns through the serial fix loop, a third failure is `BLOCKED`, and a fourth attempt is forbidden. The controller must not reconcile the owner checkbox or dispatch final review while one remains `BLOCKED`.

## Per-task Reviewer

Dispatch one fresh read-only reviewer (`task-reviewer-prompt.md`) verifying (1) **Spec Compliance** (`PASS | FAIL | CANNOT VERIFY FROM DIFF`), (2) **Code Quality** (`APPROVED | NEEDS FIXES`, incl. `engineering-quality.md` mandatory comments/complexity/simplification checks and `ub-mode.md` Implementation branch — misses are ≥Important and never Review Debt), plus `Visual evidence: PASS | FAIL | CANNOT_VERIFY` and `E2E evidence: PASS | FAIL | CANNOT_VERIFY` for UI tasks. Output `.fp-execute/reviews/<task-id>-review.md` with Critical/Important/Minor findings (`file:line`), test/interface assessment, and `Ready for next task: YES | NO`. Controller owns continuation and blocker classification; `CANNOT VERIFY FROM DIFF` is not a pass.

## Fix Loop

Each task review scope has a maximum of three reviews. The initial review is attempt 1. A failed attempt 1 or 2 may dispatch one fresh serial fixer (`fix-prompt.md`) followed by the next review. After failed attempt 3, the controller must not dispatch a fourth review or another automatic fixer.

### Visual review decision table

| Rule ID | Planned visual scope | Core source/runtime | Visual evidence verdict | Attempt | Reproducible non-core cosmetic FAIL | Disposition | Combined PASS eligible |
| --- | --- | --- | --- | --- | --- | --- | --- |
| NO_VISUAL | no | N/A | N/A | N/A | N/A | N/A | N/A |
| CORE_GAP | yes | missing | any | 1..3 | any | BLOCKER | no |
| VISUAL_PASS | yes | trustworthy | PASS | 1..3 | N/A | ELIGIBLE | yes |
| RETRY_NONPASS | yes | trustworthy | FAIL or CANNOT_VERIFY | 1..2 | N/A | NON_PASS | no |
| ATTEMPT3_COSMETIC | yes | trustworthy | FAIL | 3 | yes | DEBT | no |
| ATTEMPT3_OTHER_FAIL | yes | trustworthy | FAIL | 3 | no | BLOCKER | no |
| ATTEMPT3_OTHER_CANNOT_VERIFY | yes | trustworthy | CANNOT_VERIFY | 3 | N/A | BLOCKER | no |

Apply exactly one Rule ID to every task review. The table is mutually exclusive and exhaustive; no prose exception is permitted.

## Visual decision application

Combined task review verdict is PASS only when Spec Compliance is PASS, Code Quality is APPROVED, no Critical/Important finding remains, planned visual resolves to VISUAL_PASS, every required `FIGCAP-*` is PASS, every core `PRES-*` is PASS, and every required UI/E2E case reaches independent `FRONTEND_E2E_PASS` with coverage and cleanup.

Task non-pass transition table:
- **Critical/Important finding:** append exact findings; at attempt 1/2 dispatch serial fixer (`fix-prompt.md`), regenerate the package, increment exactly once, and dispatch the next reviewer.
- **Evidence-only failure (`CANNOT VERIFY FROM DIFF` without Critical/Important):** append missing evidence, repair the code, review package, or missing evidence, regenerate the package, increment exactly once, and dispatch the next reviewer (use fixer only if source/test edits are required).
- **Visual/UI-E2E decision:** apply one Rule ID (via `fp.mjs review visual-decision`). `RETRY_NONPASS` at attempt 1/2 repairs/recollects evidence and consumes next attempt; `CORE_GAP`, `ATTEMPT3_OTHER_FAIL`, `ATTEMPT3_OTHER_CANNOT_VERIFY`, mock violations, and third failed E2E attempts are BLOCKER; only `ATTEMPT3_COSMETIC` is review debt.
- **Schema-inconsistent result (`NEEDS FIXES` with only Minor findings, or `Spec Compliance: FAIL` with no severity-bucket finding):** append the raw verdict and findings, normalize brief/package/reviewer evidence, regenerate the package, increment exactly once, and dispatch a corrected fresh reviewer without a fixer unless code change is proven required.
- **Malformed or unclassified combination:** append the raw verdict and evidence, classify the actual defect, repair/normalize, regenerate the package, increment exactly once, and dispatch a corrected fresh reviewer.

Every non-pass result at attempt 1 or 2 must transition through exactly one table row to the next attempt; the controller must not repeat the same attempt, accept prematurely, or defer as review debt before attempt 3. At failed attempt 3: if no main-flow blocker exists (for visual, only `ATTEMPT3_COSMETIC`), record review debt, reconcile checkbox, and continue per mode; otherwise record `BLOCKED`, leave checkbox unchecked, and pause.

Main-flow blocker conditions: (a) Critical (data loss/security/permission/corruption), (b) mandatory `engineering-quality.md` violation (required comments, unsupported complexity, invalid simplification — Important/High stays blocking at attempt 3), (c) core acceptance unavailable, (d) required build/core test fails, (e) broken declared interface blocking dependents, (f) requires scope change or missing product/architecture/security decision. Always restore the recorded review attempt across interruptions.

## Model Selection

State capability expectations, not guessed model IDs: use highest tier for controller decisions, cross-end/security/migration/complex UI, reviewers, blocking fixes, and final review; balanced tier for routine tasks only when policy permits; lightweight for trivial read-only checks. Never silently downgrade.

## Completion and Final Review

Read `${CLAUDE_PLUGIN_ROOT}/skills/fp-final-review/final-review-contract.md` once before creating or resuming an SDD final-review scope.

After every task passes or reaches attempt 3 with non-blocking review debt only:
1. Verify via `fp.mjs artifact validate` & `fp.mjs review progress-state` that all owner checkboxes are checked, no `BLOCKED`/UI-E2E blockers remain, and Minor findings are fixed or deferred.
2. Before final attempt 1, create one opaque stable `reviewScopeId` (from slug + Base SHA + ledger nonce; never HEAD/reviewer/session/finding). Set `reviewAttempt=1`, `maxReviewAttempts=3`, `priorReviewPath=N/A`, `priorFindingDispositions=N/A`, `lastReviewedHead=N/A`.
3. Run the clean-snapshot checkpoint before consuming each final review attempt: reconcile and commit authorized implementation and execution artifacts (never unrelated edits); verify `git status --short` is empty. A failed clean-snapshot checkpoint does not consume a review attempt. Capture reviewedTargetHead from HEAD (`CLEAN`).
4. Set `reviewPhase=pending-dispatch` and `packageParentHead=reviewedTargetHead`. Run `fp.mjs review scope-inventory` and generate the final package (`.fp-execute/packages/final-review-package.md` via `final-review-package-template.md`) with literal `POST_COMMIT_EXTERNAL` sentinels for `evidenceCommitHead`/`dispatchHead`, and append the matching pending ledger event.
5. Create one evidence-only commit containing only the final package and allowed pending ledger evidence (parent = `packageParentHead=reviewedTargetHead`, tree CLEAN).
6. Externally resolve evidenceCommitHead from current HEAD (`evidenceCommitHead=dispatchHead=current HEAD`) and verify via `fp.mjs review verify-dispatch --phase pending-dispatch --change <change-dir> --target-head <reviewedTargetHead> --package-parent <packageParentHead>` (checks `dispatchHead^ == packageParentHead`, `rev-list --count == 1`, allowed evidence-only delta, product source unchanged, tree CLEAN). Never rewrite the package to embed post-commit SHA.
7. `fp-final-review is required for final review scope`: dispatch fp-final-review with `reviewScopeId`, `reviewAttempt`, `maxReviewAttempts=3`, `priorReviewPath`, `priorFindingDispositions`, `finalReviewPackage`, `lastReviewedHead`, `reviewedTargetHead`, `packageParentHead`, runtime `evidenceCommitHead`, runtime `dispatchHead`, and `reviewPhase=pending-dispatch` (`headRef` = `reviewedTargetHead`). If unavailable, record `BLOCKED`.
8. On return, set `reviewPhase=review-completed` (verify via `fp.mjs review verify-dispatch --phase review-completed`: historical dispatchHead remains the current committed HEAD, only final report/result-ledger paths may be uncommitted; persist the result before advancing). Write `reviewPhase=result-committed` in the result event; the result commit records the prior dispatchHead and does not record its own SHA; then commit the final review report and ledger evidence without rerunning review.
9. Final verdict mapping: `PASS` completes scope; `PASS_WITH_NOTES` ends the final review scope with non-blocking review debt; `FAIL` is a failed final review attempt; `BLOCKED` is a main-flow blocker and pauses. A final `BLOCKED` verdict consumes its current attempt; once resolved below attempt 3, run clean-snapshot checkpoint and increment exactly once before the next final review; at attempt 3 remain `BLOCKED` (only explicit user authorization may open a new final review scope, never attempt 4).
10. Final severity mapping: `Critical` stays Critical; `High` maps to Important and is a main-flow blocker; `Medium` maps to Important; `Low` maps to Minor (Medium blocks only if meeting main-flow blocker conditions).
11. After `FAIL` at attempt 1/2, set `reviewPhase=fixing` and dispatch `fix-prompt.md` with `Review scope: final`, `BRIEF_PATH=N/A`, attempt, package, report, context, exact findings, and `.fp-execute/reports/final-review-fixes.md`. Preserve `reviewScopeId`, update `priorReviewPath`, `priorFindingDispositions`, `lastReviewedHead`, increment `reviewAttempt` once, commit fixes, and repeat steps 3–7 (`lastReviewedHead..HEAD` → `lastReviewedHead..<reviewedTargetHead>`). Never dispatch attempt 4.
12. On resume, restore the recorded final review attempt, `reviewPhase`, scope state, `packageParentHead`, and historical runtime evidence, then run `fp.mjs review verify-dispatch` and Branch by phase:
    - `pending-dispatch`: current clean HEAD is the unique direct child of packageParentHead; verify allowed evidence-only delta and reconstruct `evidenceCommitHead=dispatchHead=current HEAD` without relying on a ledger self-recorded commit SHA.
    - `review-completed`: historical dispatchHead remains the current committed HEAD; only final report/result-ledger paths may be uncommitted; validate and persist the result before advancing.
    - `result-committed`, `fixing`, or `complete`: must not set dispatchHead=current HEAD. Recover historical dispatchHead from result event, verify dispatchHead is an ancestor of current HEAD, `dispatchHead^ == packageParentHead`, 1-commit delta, and verify successors after dispatchHead against phase-allowed result evidence/fix paths (violation → `BLOCKED`).
    A result commit records the prior dispatchHead and does not record its own SHA. After `PASS`/`PASS_WITH_NOTES` checks pass, set `reviewPhase=complete` without rerunning review and output the final execution report (completed tasks, commits, validation, artifact paths, minor/debt, final review result, CodeGraph sync, UI/E2E evidence, `/fp-archive` recommendation).

## CodeGraph write freshness

After any source/test/config/schema write, set graph state `dirty-after-write` (`never query a dirty graph`; use native search). If `.codegraph/` existed before writes, run one `post-write-sync` (`codegraph sync <project-root> --quiet`) before each mutated step-confirmation, final, or blocker return (`must not block completion`; no `status`, no `.codegraph/` commit, no `init`).

## Invariant recap

Serial implementers; read-only reviewer; max 3 reviews per scope (no attempt 4); owner checkbox beats ledger; `CANNOT VERIFY FROM DIFF` is not pass; never broaden task scope.
