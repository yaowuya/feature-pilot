---
name: fp-module-review
description: Use when a user asks for an evidence-driven code review of one large functional module or several related modules, especially when the work must persist across sessions and may include findings, compatibility decisions, approved fixes, or convergence verification.
---

## FeaturePilot workspace and information layer

插件资源锚定、`${CLAUDE_PLUGIN_ROOT}` 路径映射、共享 `fp.mjs` 脚本与缺失即停止规则见 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md`；不要在消费者项目中搜索 `skills/**`。代码导航前读 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/codegraph.md`（可选、candidate-only）；产出物遵守共享 `Process document language`。

---

# FeaturePilot Module Review

`fp-module-review` is the persistent, evidence-driven workflow for reviewing one large functional module or several related modules: freeze scope/compatibility, review ownership waves, record stable Findings, gate observable behavior changes, apply authorized minimal fixes, and verify convergence. It does not replace `fp-final-review`, PR review, or whole-repo audits.

## Deterministic CLI helpers

```text
node "<plugin-root>/skills/_shared/scripts/fp.mjs" ledger next-id --dir fp-docs/module-reviews/<slug> --prefix MR-F
node "<plugin-root>/skills/_shared/scripts/fp.mjs" ledger module-review-check --workspace fp-docs/module-reviews/<slug>
```

## Inputs & Canonical workspace

Accept `slug`, `targets` (repo-relative dirs/files/symbols/modules), `focus`, `mode` (`full` default | `review-only` | `resume`), and optional `baseRef` (current source defines behavior). Derive deterministic kebab-case `slug` when absent and reuse on resume. On ambiguity ask one bounded question and must not silently broaden targets. Multiple targets require explicit user grouping or proven functional boundary.

Use exclusively `fp-docs/module-reviews/<slug>/`: `review.md` (entry/status/counts/manifest only), `scope.md` (targets/integrations/exclusions/write & protected paths), `baseline.md` (snapshot/compatibility contracts/test baseline/command-safety ledger), `waves.md` (waves/dependencies/status), `findings/MR-FNNN.md` (sole Finding owner), `summary.md` (final reconciliation), `.fp-module-review/progress.md` (append-only recovery evidence, never owns Finding state). Never duplicate Finding state outside `findings/MR-FNNN.md`.

## Exact lifecycle

Record exactly one current state: `SCOPING`, `BASELINING`, `REVIEWING`, `TRIAGING`, `WAITING_APPROVAL`, `FIXING`, `VERIFYING`, `BLOCKED`, `COMPLETE_WITH_AWAITING`, `COMPLETE`.

Normal flow: `SCOPING → BASELINING → REVIEWING → TRIAGING → WAITING_APPROVAL | FIXING → VERIFYING → COMPLETE_WITH_AWAITING | COMPLETE`. `SCOPING`, `BASELINING`, `REVIEWING`, and `TRIAGING` are read-only for product source and existing tests. `review-only` never enters `FIXING`.

## SCOPING & BASELINING

Read in order: project instructions → `fp-docs/manifest.md` + relevant settings/facts → resolved targets & direct integrations/tests → Git HEAD/status/diff. Build inventory of targets, proven direct integrations (do not pull unrelated callers/shared infra), exclusions, allowed/protected paths, and unavailable external systems. CodeGraph is navigation only (`MCP → CLI → native search`); verify every edge against current source/native search/tests/command output.

In `BASELINING`, freeze current compatibility contracts (API/schema/error/timing/logging/storage/permissions/lifecycle/UI) and capture existing-test baseline (exact env/command/counts/warnings/gaps; never weaken assertions or hide failures).

### Command safety

Inspect scripts/wrappers/configs before execution: `SAFE` (read-only or writes only isolated test/report/cache/temp outputs), `UNSAFE` (installs/migrations/seeds/deploys/formats/snapshot updates/Git mutations/real external systems/destructive actions), `UNKNOWN` (side effects unproved). Only `SAFE` commands may run; `UNSAFE` and `UNKNOWN` must not run. Record skips and gaps.

## REVIEWING waves & TRIAGING

Partition into coherent ownership/call-flow waves across applicable dimensions (API/contracts, domain/error handling, state/concurrency/ordering, lifecycle/cleanup/resources, storage/cache/integrations, logging/config/security/readiness, tests). Parallel read-only agents return candidates only; controller gates verification, deduplication, ID allocation, and owner writes.

Allocate `MR-FNNN` monotonically via `fp.mjs ledger next-id --prefix MR-F` (never reuse/renumber). A candidate becomes `confirmed` only with current source + supplementary proof (failing test, repro, verified call path, contract contradiction, safe command output); otherwise `rejected`. Record all `finding-template.md` fields. Severity: `Critical | High | Medium | Low` (no style preferences).

Allowed transitions: `candidate → confirmed | rejected`; `confirmed → awaiting-user-confirmation | fixed | blocked`; `awaiting-user-confirmation → approved | blocked`; `approved → fixed | blocked`; `blocked → approved | fixed`; `fixed` and `rejected` are terminal.

## Observable behavior approval gate

A production fix is authorized only when observable behavior impact is `none`, or the user explicitly approves its stable ID and proposed behavior (never infer from role, severity, deadline, or another Finding). Non-`none` impact sets `awaiting-user-confirmation` and enters `WAITING_APPROVAL` while independent read-only waves continue.

## FIXING

Freeze exact allowed/protected paths from the Finding owner and run one bounded TDD loop: narrow failing test (RED) → minimal production fix → target test GREEN → owner scope + adjacent regression → inspect skips/xfails/warnings/protected diffs → update Finding owner + append progress event. Never broaden scope, weaken assertions, install deps, or mark fixed from inspection alone. Strict expected-failure tests never count as fixed.

After any product-source write, mark graph `dirty-after-write` (`never query a dirty graph`) and run at most one `post-write-sync` against an existing graph before returning (failure non-blocking).

## Resume, VERIFYING, and completion

`resume` reads `review.md`, manifest, owner artifacts, and last progress event; compares HEAD, `working-tree fingerprint`, config/command/env/Finding owners; invalidates affected evidence and resumes from earliest necessary state (`SCOPING` / `BASELINING` / `REVIEWING` / `FIXING` / `VERIFYING`). Preserve unexplained edits and enter `BLOCKED` if ownership/safety cannot be proved.

Run `fp.mjs ledger module-review-check --workspace fp-docs/module-reviews/<slug>` during `VERIFYING`:
- `COMPLETE` requires: all waves complete; no Finding in `candidate`/`confirmed`/`approved`/`awaiting-user-confirmation`/`blocked`; every fixed Finding has fresh RED/GREEN/owner/adjacent regression; required `SAFE` checks passed; no unexplained protected/out-of-scope diff; summary matches current HEAD & `working-tree fingerprint`.
- `COMPLETE_WITH_AWAITING` requires the same except ≥1 Finding remains `awaiting-user-confirmation`, their production behavior is unchanged, deterministic evidence is preserved, and the summary lists exact IDs and decisions; it must not claim all defects are fixed.
- Use `CANNOT_VERIFY` for unavailable claims or `BLOCKED` when trustworthy conclusion is impossible.

## Template loading & Completion response

Load templates from `${CLAUDE_PLUGIN_ROOT}/skills/fp-module-review/` just before writing each owner (`review-entry-template.md`, `scope-template.md`, `baseline-template.md`, `waves-template.md`, `finding-template.md`, `summary-template.md`, `progress-event-template.md`), preserving headings/tables with no leftover placeholders.

Respond concisely with workspace path, state, targets/waves, Finding counts by state/severity, exact fixed/awaiting IDs, verification summary, `CANNOT_VERIFY` claims, blockers, and next decision. Do not commit, push, open PR/MR, or invoke `fp-final-review` unless separately requested.
