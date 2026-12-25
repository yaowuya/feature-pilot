---
name: fp-archive
description: Use when a completed FeaturePilot change has passed final review and the user wants to archive its artifacts and update project history.
---
## FeaturePilot workspace and information layer

插件资源锚定、`${CLAUDE_PLUGIN_ROOT}` 路径映射、共享 `fp.mjs` 脚本与缺失即停止规则见 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md`；不要在消费者项目中搜索 `skills/**`。

Read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md`, `${CLAUDE_PLUGIN_ROOT}/skills/_shared/artifact-layout.md`, and `${CLAUDE_PLUGIN_ROOT}/skills/fp-final-review/final-review-contract.md` once before acting.
Read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/ui-e2e-contract.md` once before checking a UI-bearing archive candidate; it owns the non-waivable UI/E2E archive boundary.
叙述性内容默认使用中文；代码、命令、路径、技术标识符、API 字段以及契约要求精确匹配的英文 schema 标题保留必要英文；用户或项目设置明确指定其他语言时按共享优先级执行。
---

# fp-archive — 变更归档

将已完成并通过终审的变更 `<slug>` 归档至 `fp-docs/archive/YYYY-MM-DD-<slug>/`，并更新 `fp-docs/history/history.md`。

## 确定性门禁脚本（优先执行）

```text
node "<plugin-root>/skills/_shared/scripts/fp.mjs" gate check-archive --change fp-docs/changes/<slug>
node "<plugin-root>/skills/_shared/scripts/fp.mjs" prototype gitignore-guard --root <project-root> [--apply]
```

## 执行步骤

### Step 1: 确定归档目标

有 slug 参数直接定位 `fp-docs/changes/<slug>/`；无参数则列出 `fp-docs/changes/` 供用户选择。归档会移动目录并更新历史，必须先完成全部归档前检查（含 UI/E2E 与 Figma Final Gate），展示源/目标路径与检查摘要，等待用户明确确认后再移动。

### Step 2: 归档前检查

运行 `fp.mjs gate check-archive --change fp-docs/changes/<slug>`（退出码 `2` 表示不可豁免阻塞；无 `node` 时按各契约手工执行以下 4 项检查）：

1. **canonical-first Consumer**（对面是 Producer；detect both alternatives before reading either）：按 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/artifact-layout.md` 互斥解析唯一 canonical form（`prd.md`/`prd/00-index.md`、`proposal.md`/`proposal/00-index.md`、`design/backend.md`/`design/backend/00-index.md`、`design/frontend.md`/`design/frontend/00-index.md`、`tasks/plan-backend.md`/`tasks/backend/00-index.md`、`tasks/plan-frontend.md`/`tasks/frontend/00-index.md`）；split 按 manifest order 读取；`tasks/00-overview.md` exists exactly when both backend and frontend plans exist; A single-end plan never has an overview。indexless split、historical path、dual form、缺失/重复 manifest entry、duplicate owner、unindexed fragment、非 `tasks`-kind 的 executable checkbox、task ID/checkbox 无 unique task owner 或重复、dependency cycle 均为 structural conflict 阻塞（no read-only compatibility）。
2. 仅在解析出的 task-owner files 检查未完成 checkbox，并与 `.fp-execute/progress.md` 的 unfinished/blocked/failed 记录对账（ledger 仅作恢复证据）。
3. 确认 `fp-docs/archive/YYYY-MM-DD-<slug>/` 尚不存在。
4. 若存在原型，读取 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/prototype-contract.md`，拒绝双模式/不完整目录；检查共享 **prototype-gitignore-guard**（`fp-docs/.gitignore` 与 `git ls-files`），将所需 diff/取消跟踪路径纳入 Step 3 批准范围，移动前完成保护、移动后复验仍被忽略且未入索引；不得执行未经批准的 manifest 命令，原型 Mock 不能替代真实 UI/E2E gate。

### Step 2.1: UI/E2E Final Gate

展示移动摘要或请求确认前，核对最新（latest）final review 报告的 `UI/E2E Gate` 及其引用的 task/case evidence、coverage matrix 与 cleanup 记录；报告/证据缺失、过期或歧义即 `BLOCKED`。

`UI/E2E Gate: FAIL` 或 `BLOCKED` 时，任何 core UI/E2E gap、mock violation、`Mocked Core API` 非 `false`、missing required E2E/matrix、cleanup 缺失或 lifecycle `BLOCKED` 均阻止归档，不得展示“继续归档”选项。The archive must not proceed on `FAIL` or `BLOCKED`. A user confirmation cannot override or waive this gate. This gate is separate from ordinary non-core incomplete task confirmation; archive is not a second completion authority. 仅通过的 `UI/E2E Gate: PASS`，或 `UI Case Inventory / N/A Reconciliation` 证明当前快照零 UI-bearing source/无 Figma UI scope/无 mapped-current 或 unowned frontend diff 的 `N/A`，方可继续。

### Step 2.2: Figma Completion Gate

当前 scope 使用 `fp-figma` 时，在确认前核对覆盖当前快照的 latest final review、`Figma Completion Status: COMPLETE`、每项 required `FIGCAP-*`、core `PRES-*`、core Visual Case 及 independent Figma review；缺失、过期或歧义即 `BLOCKED`。任一 `FAIL`、`CANNOT_VERIFY`、`BLOCKED` 或 `INCOMPLETE` 均阻止归档。The archive must not proceed on `FAIL`, `CANNOT_VERIFY`, `BLOCKED`, or `INCOMPLETE`. A user confirmation cannot override or waive this gate.

### Step 3: 展示并确认

仅在 Step 2、2.1 及适用 2.2 全部通过后，展示源路径、目标归档路径、结构摘要、UI/E2E 与 Figma Gate 结果及 ordinary non-core 未完成项，等待用户明确确认。

### Step 4–6: 移动、更新 history.md 并完成

1. 将 `fp-docs/changes/<slug>/` 整体移动到 `fp-docs/archive/YYYY-MM-DD-<slug>/`（含原型时先按批准完成 gitignore 保护，移动后在归档位置复核相对资源与本地预览，不执行过期构建命令）。
2. 在 `fp-docs/history/history.md` 末尾追加：
   ```markdown

   ## YYYY-MM-DD: <slug>

   **目标：** （来自 resolved proposal Why，1-2 句话）
   **变更点：**
   - （来自 resolved proposal What Changes）
   **结构冲突：** （拒绝的 exact historical/dual paths；无则写 None）
   **归档路径：** `fp-docs/archive/YYYY-MM-DD-<slug>/`
   ```
3. 输出：`✅ 已归档：fp-docs/archive/YYYY-MM-DD-<slug>/`
