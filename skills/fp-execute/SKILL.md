---
name: fp-execute
description: Use when an approved FeaturePilot task plan should be implemented directly in the current context without SDD orchestration.
---

## FeaturePilot workspace and information layer

插件资源锚定、`${CLAUDE_PLUGIN_ROOT}` 路径映射、共享 `fp.mjs` 脚本与缺失即停止规则见 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md`；不要在消费者项目中搜索 `skills/**`。

Read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md` and `${CLAUDE_PLUGIN_ROOT}/skills/_shared/artifact-layout.md` once before acting.
Read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/ui-e2e-contract.md` once before executing UI-bearing work; it owns delivery levels, allowed lifecycle paths, real-E2E evidence, zero-mock rules, coverage status semantics, customer-selected browser capability, retry, and non-waivable blocking.
For a new frontend module, frontend refactor, or new frontend source files, read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/frontend-reuse-contract.md` once; verify reuse decisions and Plan directory confirmation before creating files.
Before writing/changing code, read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/engineering-quality.md` and the Implementation branch of `${CLAUDE_PLUGIN_ROOT}/skills/_shared/ub-mode.md`. If `<project-root>/.codegraph/` exists, read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/codegraph.md` once.
---

# FeaturePilot Execute

直接执行已确认的 `{{tasksPath}}` 任务清单。**自动化模式：`{{automationMode}}`** | **任务状态：{{tasksSummary}}**

## 确定性脚本（优先执行）

```text
node "<plugin-root>/skills/_shared/scripts/fp.mjs" artifact validate --change <change-dir> --mode Consumer
node "<plugin-root>/skills/_shared/scripts/fp.mjs" artifact next-task --change <change-dir>
node "<plugin-root>/skills/_shared/scripts/fp.mjs" artifact sync-overview --change <change-dir> --apply
node "<plugin-root>/skills/_shared/scripts/fp.mjs" review progress-state --change <change-dir>
node "<plugin-root>/skills/_shared/scripts/fp.mjs" ui-verify check-evidence --change <change-dir>
```

## 直接执行契约

- 在当前执行上下文直接完成任务；默认不派发独立 worker（Figma-derived UI scope 或含 `FIGCAP-*`/`PRES-*` 的任务必须派发 fresh independent read-only reviewer）。
- The process artifact set normally includes `.fp-execute/progress.md`, the unique task-owner checkbox, and a valid two-end plan's derived `tasks/00-overview.md`; Figma-derived UI scope or a task with required `FIGCAP-*` / `PRES-*` additionally requires `.fp-execute/reviews/<timestamp>-figma-review.md` as the independent Figma review artifact.
- 每个任务执行 TDD、必要验证和一次 inline 自审；问题在当前任务内修复重测。
- `fp-execute` 不拥有 final review scope；全部任务完成后输出执行报告，只提示运行独立的 `fp-final-review`。只有用户明确要求 `fp-execute-sdd` 时才切换 SDD。

## 执行模式

- **半自动模式（semi）**：运行 `fp.mjs artifact next-task` 与 `review progress-state`，展示待办任务及 owner path，询问起始任务；每完成一个任务更新唯一 owner checkbox、ledger 与派生 overview 后汇报并等待确认。
- **全自动模式（full，默认）**：按依赖顺序逐个完成全部未完成任务；单任务测试/验证失败最多修复重试 3 次，仍失败记录 `BLOCKED` 暂停；全部完成后输出报告并提示运行 `fp-final-review`。

## Canonical 输入解析与 Pre-flight Plan Review

运行 `fp.mjs artifact validate --change <change-dir> --mode Consumer` 按 canonical-first Consumer（非 Producer；detect both alternatives before reading either）解析唯一 canonical form（`prd.md`/`prd/00-index.md`、`proposal.md`/`proposal/00-index.md`、`design/backend.md`/`design/backend/00-index.md`、`design/frontend.md`/`design/frontend/00-index.md`、`tasks/plan-backend.md`/`tasks/backend/00-index.md`、`tasks/plan-frontend.md`/`tasks/frontend/00-index.md`）；split 按 manifest order 读取；拒绝 missing/duplicate/unindexed fragment、historical path、root-level `design-backend.md`/`design-frontend.md` 或 dual form 为 structural conflict。仅 `tasks`-kind fragment 可含 checkbox，每 task ID 唯一对应一个 unique task owner，验证依赖无环；`tasks/00-overview.md` exists exactly when both backend and frontend plans exist；A single-end plan never has an overview；双端 overview 进度为从 owner checkboxes 计算的 derived progress summary（`fp.mjs artifact sync-overview --apply`）。执行代码前一次性检查计划范围、`Global Constraints`、`Interfaces`、无 `TBD`/`TODO`/`按需处理` 占位词及前端骨架；有冲突先汇总暂停。

## 执行状态

维护 `fp-docs/changes/<slug>/.fp-execute/progress.md`（任务不在标准 change 目录时放同级 `.fp-execute/progress.md`），含 `Plan files`、`Base SHA`、`## Completed`、`## Blocked`、`## Notes`。Task-owner checkbox 是唯一完成权威；ledger is recovery evidence, not a second completion authority（用 `fp.mjs review progress-state` 对账）。完成每任务时同步更新 checkbox、ledger（含预期失败原因、Make it Right 范围、`crapper`/`dryer`/`mutator` 结果、UI case 证据引用）与派生 overview。

## UI-bearing Task Gate

Before each UI-bearing confirmed task, resolve its unique stable task owner and read the matching `UI/E2E Delivery Contract` and `Visual Evidence Manifest` rows by `Task ID + Case ID` from the canonical frontend plan. The UI/E2E contract links existing visual evidence and does not duplicate visual-manifest fields: approved-design provenance, Figma mapping, viewport/fixture, reference/current/diff, mask, visual acceptance, and visual command remain the Visual Evidence Manifest's only fields.

For every matched case, record lifecycle-gate evidence under the existing task ledger and canonical case directories; this is recovery/verification evidence only, and the unique task-owner checkbox remains the sole plan-completion authority. First prove `SOURCE_READY` from the source-derived condition / requirement reference, route, and real test account or role. Implement the case as `STATIC_UI_READY`, then require the existing Visual Evidence Manifest to pass as `VISUAL_REVIEW_PASS`.
After `STATIC_UI_READY`, direct execution must run its separate visual-review pass before any case advances. It is independent of implementation, read-only, must not modify files, and checks only the Visual Evidence Manifest `reference`, `current`, and `diff` artifacts against the real runtime route/state. Direct execution records exactly `VISUAL_REVIEW_PASS`, `CANNOT_VERIFY`, or `FAIL`; only `VISUAL_REVIEW_PASS` may continue, and only then may an `interactive` or `business-flow` case enter `INTERACTION_READY`. `CANNOT_VERIFY` is `BLOCKED`. On visual `FAIL`, return only to `STATIC_UI_READY`; on interaction or required-E2E `FAIL`, return only to `INTERACTION_READY`. Preserve prior visual-pass evidence only while current source and real runtime state still match it; otherwise run the separate visual-review pass again.
Before a fresh visual review or retention decision, read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/visual-review-reuse.md` and persist the read-only review output/current revalidation in the existing ledger; the reviewer writes no files. For `business-flow`, apply the shared Business Workflow Closure in the existing E2E result and per-case coverage matrix. Neither path changes task ownership, independent review, required fresh E2E, or retry limits.
- `static-only` follows `SOURCE_READY -> STATIC_UI_READY -> VISUAL_REVIEW_PASS -> FINAL_REVIEW -> ARCHIVE` only after its visual pass and evidence-backed `E2E Applicability: N/A` reason. It must not enter `INTERACTION_READY` or `FRONTEND_E2E_PASS`.
- `interactive` and `business-flow` follow `SOURCE_READY -> STATIC_UI_READY -> VISUAL_REVIEW_PASS -> INTERACTION_READY -> FRONTEND_E2E_PASS -> FINAL_REVIEW -> ARCHIVE`. At `INTERACTION_READY`, prove the real target browser can operate the required controls; at `FRONTEND_E2E_PASS`, run real browser E2E and record `E2E Applicability: REQUIRED`.
- Required E2E cannot be `SKIPPED` or manual-approved, and a screenshot is not E2E evidence. A required UI/E2E gap cannot become non-blocking debt, `N/A`, `PASS`, `PASS_WITH_NOTES`, a manual approval, or a waived check; it is `BLOCKED`.

For each required E2E case, create and maintain `.fp-execute/e2e/<task-id>/<case-id>/`, including `coverage-matrix.md`. Record `Executed command`, `Environment identity`, `Destination`, `Start`, `End`, `Attempts`, `Test IDs`, `Artifacts`, and `Cleanup`; link the real-browser result and the Visual Evidence Manifest separately. Derive coverage from source and confirmed requirements: happy paths and branches; validation and boundaries; loading, empty, error, and retry states; permissions and isolation; persistence and navigation; state transitions and concurrency; and applicable API pagination, filtering, sorting, and compatibility. A real environment condition that cannot safely be verified is `BLOCKED`, never a mock or an E2E `N/A`.

Real E2E has an absolute zero-mock rule. It must not use `page.route`, `route.fulfill`, MSW, Cypress stubs/intercepts, fixture JSON, mock modules, hard-coded API data, frontend store/localStorage business-data injection, database seed, or direct backend/API writes that bypass the normal UI flow. For `business-flow`, prove the browser reaches the real core API, record `Mocked Core API: false`, observe the real persistence or permission result, and perform cleanup of test-created data through an approved normal flow or documented real-environment cleanup mechanism that does not replace the tested UI flow.

Prefer a verified existing project runner, installed browser extension, or existing local `playwright-cli`. If none is available, stop at `BROWSER_CAPABILITY_GATE`: report the discovered capabilities and impacts, then let the customer choose an extension, a global local-CLI installation, or no installation. The customer must run the displayed exact command or explicitly authorize FeaturePilot to run that exact command for this occasion. Never silently install a tool or browser component, add/update project dependencies, alter a lockfile, overwrite/create project configuration, change CI, or upgrade unrelated dependencies. Record the selected capability, customer choice, command, resolved version, and artifacts in case evidence. No approved usable capability is `BLOCKED`, never a mock fallback.
For Figma-derived UI scope or any task with required `FIGCAP-*` / `PRES-*`, before updating the unique task-owner checkbox or reporting this task complete, create `.fp-execute/reviews/<timestamp>-figma-review.md` using `${CLAUDE_PLUGIN_ROOT}/skills/fp-figma/figma-review-template.md` through a fresh independent read-only reviewer. The reviewer must inspect the approved Figma/static source, `figma-capabilities.md`, `figma-preservation.md`, Visual Cases, and actual diff. Only every required `FIGCAP-*`, core `PRES-*`, and core Visual Case `PASS`, with no unapproved behavior change, permits task completion; direct execution must not self-approve it.
After a UI/E2E failure, diagnostic retries may continue only through attempt 3. A third failed attempt is `BLOCKED`; a fourth attempt is forbidden. Do not update the unique task-owner checkbox as complete or continue that task to final handoff while any required lifecycle gate, coverage condition, real-E2E result, cleanup, or mock check is `BLOCKED`.

## TDD 执行流程与 CodeGraph 写后刷新

每任务步骤：读唯一 task-owner → 核对未完成 → **Make it Work**（写失败测试并观察预期失败 → 按 `engineering-quality.md` 与 `ub-mode.md` Implementation 分支写最小实现、docstring、原因注释与简化标记 → 运行测试/lint/typecheck/build/视觉检查）→ **Make it Right**（本 diff 内整理结构并重测，记录 `crapper`/`dryer`/`mutator`）→ **inline 自审** → 更新唯一 owner checkbox、执行 `fp.mjs artifact sync-overview --apply`、提交本任务并记录 ledger。

首次源码/测试/配置写入标记 `dirty-after-write`（`never query a dirty graph`，后续用原生搜索）；若写入前已有 `.codegraph/`，在半自动汇报、全自动最终汇报或阻塞返回前执行一次 `post-write-sync`（`codegraph sync <project-root> --quiet`，`must not block completion`，不重跑 `status`、不提交 `.codegraph/`、不隐式 `init`）。

## 完成汇报

汇报已完成/未执行任务、关键修改文件、验证命令与结果、progress ledger 路径与残余风险、CodeGraph `post-write-sync` 状态及每 UI case 的 lifecycle gate / Visual / E2E / coverage-matrix 链接。
- 若有任何 unresolved UI core gap、required E2E、real-business closure、cleanup、coverage 或 mock violation 为 `BLOCKED`，must not hand off to `fp-final-review`；输出 `.fp-execute/e2e/<task-id>/<case-id>/`、已尝试命令和所需人工决策，并保持 task owner 未完成。
- 全部门禁满足后，提示下一步运行独立的 `fp-final-review`，通过后再执行 `/fp-archive`。
