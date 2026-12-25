---
name: fp-plan-frontend
description: Use when generating frontend FeaturePilot task plans from the resolved logical proposal and canonical frontend design representation, especially for project-configured component libraries, Figma mapping, page, route, state, API, style, and visual-check work.
---
## FeaturePilot workspace and information layer

插件资源锚定、`${CLAUDE_PLUGIN_ROOT}` 路径映射、共享 `fp.mjs` 脚本与缺失即停止规则见 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md`；不要在消费者项目中搜索 `skills/**`。

Read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md` and `${CLAUDE_PLUGIN_ROOT}/skills/_shared/artifact-layout.md` once before acting.
Read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/ui-e2e-contract.md` once when UI scope exists; it owns UI Delivery Level, allowed staged lifecycle, real frontend E2E, coverage, customer-selected browser capability, blocking, final-review, and archive rules.
For a new frontend module, frontend refactor, or new frontend source files, read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/frontend-reuse-contract.md` once and apply its Plan Directory Confirmation before implementation.
---

# FeaturePilot Frontend Plan

从已确认前端设计生成前端 TDD 执行计划。写前写后优先运行：
`node "<plugin-root>/skills/_shared/scripts/fp.mjs" artifact resolve|validate --change fp-docs/changes/<slug> --mode Producer`

## Canonical input resolution & Historical layout blocker

- Resolve the proposal representation before reading either form: detect `proposal.md` and `proposal/00-index.md`, reject dual or malformed state as a structural conflict, then read the small file or every split fragment in complete manifest order.
- Resolve the frontend design representation before reading either form: detect `design/frontend.md` and `design/frontend/00-index.md`, reject dual or malformed state as a structural conflict, then read the small file or every split fragment in complete manifest order (canonical-first; verify parent-supplied paths against disk).
- 检测到 `fp-docs/changes/<slug>/design-frontend.md` 时立即作为 structural conflict 阻塞，不读取正文。无 canonical 前端设计入口时停止，不建占位文件。

读取 `fp-docs/manifest.md`、已解析 proposal 与前端设计、相关 `settings/{agent,frontend,prototype-style}.md`，及适用时的 `.fp-execute/figma-capabilities.md` 与 `.fp-execute/figma-preservation.md`。

## Output

拒绝 historical/dual 冲突后选择互斥（mutually exclusive）唯一形态：

```text
Small form: fp-docs/changes/<slug>/tasks/plan-frontend.md
Split form: fp-docs/changes/<slug>/tasks/frontend/00-index.md plus indexed fragments
```

Split form must not create or retain `plan-frontend.md`. For form selection, default to the small form while expected to fit within 500 lines and 30,000 characters; select split form only when expected to exceed either limit, user explicitly approves split form, or an applicable target-project setting explicitly requires it. Task groups and ownership domains define fragments only after split form has been selected. Any produced file that exceeds 500 lines or 30,000 characters is invalid.

Split form 语义分片（拆分时读 `${CLAUDE_PLUGIN_ROOT}/skills/fp-plan/task-layout-template.md` 用 `Order / File / Kind / Owns` manifest）：
- `00-index.md`（仅导航与 ownership metadata）、`01-context.md`（The `context` fragment uniquely owns header, goal, Global Constraints, file structure, page goal, and visual context）、`05-interfaces.md`（The `interface` fragment uniquely owns component, state, API, route, interaction, style, responsive, and Visual / UX contracts.）、`10-<topic>-tasks.md`（`tasks`）、`90-coverage.md`（The `coverage` fragment uniquely owns proposal/design/visual coverage and verification mapping.）。
- Each executable task checkbox exists exactly once: in `plan-frontend.md` or one `tasks`-kind fragment. Use stable IDs `frontend-001`, `frontend-002`, ... numbering continues across fragments and never resets per file. Return `(task ID, owner file, dependencies)` to `fp-plan`；本 skill 不写 `tasks/00-overview.md`。

## Planning rules

- 提取具体 `Global Constraints`；适用前端范围填 Frontend Scope（新模块在 Plan 交付开头展示目录树、逐文件职责、new/modify/reuse 与接入点并纳入同一次确认，按 `frontend-reuse-contract.md` 处理结构差异）。不猜测框架、组件库或前缀。
- 每任务含 `Interfaces`（Consumes / Produces / Contract checks），依赖顺序：API wrapper → state/store → route → page skeleton → component details → style/visual → lint/build/Visual Checks。
- **Figma 映射与能力**：完整 Figma 大稿按设计 owner 的 `Figma Source Scope` 映射全部 included 页面/弹窗/状态与已解析标注到 Task ID + Case ID；每项 required `FIGCAP-*` 与 `PRES-*` 绑定唯一 task owner 与运行态重放验证；Figma 衍生计划记录 `Figma only`（无信任 Figma 时原型仅 `FUNCTION_SCOPE_ONLY` 且视觉为 `CANNOT_VERIFY`）。
- **Visual Evidence Manifest**：每个需视觉验收的 task 携带 case-level `Visual Evidence Manifest`（`.fp-execute/visual/<task-id>/<case-id>/{manifest.md, reference.png, current.png, [diff.png]}`），字段含 Approved design source、Figma node、revision/time、Frame/variant、variables / Auto Layout / assets、Runtime route、Scenario/state、Viewport、DPR、Locale、Theme、Deterministic non-sensitive fixture、Reference path、Current path、Diff path、Mask、Acceptance rule、Command/tool、Failure class。
- **UI/E2E Delivery Contract**：唯一 stable task owner 另建独立 `UI/E2E Delivery Contract` 表，按 `Task ID + Case ID` 关联 Visual Evidence Manifest（does not duplicate visual-manifest fields），记录 source-derived condition/requirement reference、UI Delivery Level、runtime route、E2E applicability、required lifecycle stage evidence、canonical `.fp-execute/e2e/<task-id>/<case-id>/coverage-matrix.md` path 与 N/A / BLOCKED rationale。
  - `static-only` 仅视觉通过后以有证据理由标 E2E `N/A`；`interactive` 与 `business-flow` 均为 `REQUIRED`（不可跳过、豁免或以截图替代）。`business-flow` 须计划 real core API、`Mocked Core API: false`、真实 persistence/permission result、cleanup，并按 Business Workflow Closure 绑定唯一 `WF-NNN` closure owner（前置 task 须可独立验证）。
  - 明确分阶段 `SOURCE_READY -> STATIC_UI_READY -> VISUAL_REVIEW_PASS`（交互/业务流继续 `INTERACTION_READY -> FRONTEND_E2E_PASS`）；真实 E2E 零 Mock（禁 `page.route`/intercept/MSW/Cypress stubs/fixture JSON/store 注入/DB seed/绕过 UI 直写）。
  - 复用 existing project runner、已安装 browser extension 或 local `playwright-cli`（不硬编码命令，do not define a global pixel threshold）；三者皆无则进入 `BROWSER_CAPABILITY_GATE` customer-choice gate 展示能力、影响（含 lockfile/CI 边界）与精确命令，must not create an implicit install task，do not silently install，只有客户自行执行或明确授权当前精确命令后才可继续（无获批准能力即 `BLOCKED`）。

Provenance: reference.png -> approved Figma/static design source; current.png -> real target runtime.
Local runtime screenshot must not replace reference.png. current.png requires stable data and stable environment. Optional diff/missing diff explanation must not hide absent core source/runtime evidence.
Evidence channels: browser interaction evidence is separate from screenshot evidence; browser interaction evidence must exercise approved states, and screenshot evidence must record case artifacts.

## Template, Task Format & Self-review

契约推导完成后才加载 `${CLAUDE_PLUGIN_ROOT}/skills/fp-plan-frontend/plan-template.md`。严格使用 `- [ ] **Task frontend-NNN: ...**` + `Depends on`（子节不用 checkbox）；拒绝 `TBD`/`TODO`/`按需处理`/`类似上面`/`run tests` 等占位词。返回 `fp-plan` 前运行 `fp.mjs artifact validate --mode Producer` 并核对需求/设计覆盖、视觉连续性、UI/E2E 契约、`FIGCAP-*`/`PRES-*` 与硬上限。
