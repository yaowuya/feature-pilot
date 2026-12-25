---
name: fp-start
description: Use when a user asks to run or resume the full FeaturePilot workflow for a feature after any required PRD work.
---
## FeaturePilot workspace and information layer

插件资源锚定、`${CLAUDE_PLUGIN_ROOT}` 路径映射、共享 `fp.mjs` 脚本与缺失即停止规则见 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md`；不要在消费者项目中搜索 `skills/**`。

Read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md`, `${CLAUDE_PLUGIN_ROOT}/skills/_shared/artifact-layout.md`, and `${CLAUDE_PLUGIN_ROOT}/skills/_shared/decision-ledger.md` once before acting.
---

# FeaturePilot Start

强流程开发向导，驱动 `需求 → 提案 → 设计 → 计划 → 执行 → 终审`。输入为功能描述或 resolved logical PRD content（small `prd.md` 或 split `prd/00-index.md` + fragments）的 slug；为空时只提示提供背景/目标/具体需求/约束边界，不扫描或创建文件。

## 确定性脚本（优先执行）

```text
node "<plugin-root>/skills/_shared/scripts/fp.mjs" workspace probe --root <project-root>
node "<plugin-root>/skills/_shared/scripts/fp.mjs" artifact validate --change fp-docs/changes/<slug> --mode Consumer
node "<plugin-root>/skills/_shared/scripts/fp.mjs" gate check-ledger --change fp-docs/changes/<slug> --stage proposal|design
```

## Init availability check

启动时用 `workspace probe` 检查目标项目根 `fp-docs/manifest.md`：缺失时提示 `未检测到项目根目录下的 fp-docs/manifest.md。建议先运行 /fp-init 初始化 FeaturePilot 信息层，以便记录 settings/intel；这不是强制要求。` 不阻塞、不自动跑 `/fp-init`、不创建 manifest/settings/intel；下游仅创建 `fp-docs/changes/<slug>/`。

## 强制执行契约

- **显式加载子 skill**：Claude Code 使用 Skill tool 全名（`fp:fp-propose`、`fp:fp-brainstorm`、`fp:fp-plan`、`fp:fp-execute`、`fp:fp-execute-sdd`、`fp:fp-quick`），不可用/失败停在当前门禁并报告；仅 Codex/Markdown、Cursor、Antigravity fallback 可从插件根读 `skills/fp-*/SKILL.md` 全文。
- **阶段门禁与产物核验**：阶段 1/2/3 完成后用工具（`fp.mjs artifact validate` + `gate check-ledger`）核验文件与台账证据，停下等待用户确认。
- **范围纪律**：仅在“小需求分流”且用户明确选择后才切 `fp-quick`。

### JIT `fp-eli5` handoff

仅在用户针对当前分流、阶段产物或检查点显式要求“讲简单点”/图解或接受图解建议（explicit-only JIT）时读取 `${CLAUDE_PLUGIN_ROOT}/skills/fp-start/eli5.md`，解释后仍等待原问题明确答复。

## Shared canonical artifact resolution

每阶段消费或核验前运行 `fp.mjs artifact validate --change <change-dir> --mode Consumer`，执行 canonical-first Consumer 解析（detect both alternatives before reading either：`prd.md`/`prd/00-index.md`、`proposal.md`/`proposal/00-index.md`、`design/backend.md`/`design/backend/00-index.md`、`design/frontend.md`/`design/frontend/00-index.md`、`tasks/plan-backend.md`/`tasks/backend/00-index.md`、`tasks/plan-frontend.md`/`tasks/frontend/00-index.md`）：Producer 仅写一种 canonical form；Consumer 拒绝 indexless split、historical path、dual form、unindexed fragment 或依赖环为 structural conflict（无 read-only compatibility）。split 按 manifest order 读取；仅 `tasks`-kind 拥有唯一 task ID/checkbox（unique task owner）；`tasks/00-overview.md` exists exactly when both backend and frontend plans exist; A single-end plan never has an overview，进度由 owner checkboxes 派生。

## 上下文来源规则 & Resume boundary

以当前代码和当前 slug 的 resolved logical PRD content / resolved logical proposal content / 设计与任务（small file OR split index/fragments）为准，不读取历史 `fp-docs/changes/` 或 `fp-docs/archive/`。

续办或发现已有阶段进度时，在分流前读取 `${CLAUDE_PLUGIN_ROOT}/skills/fp-start/resume.md` 并结合 `fp.mjs artifact validate` / `gate check-ledger` 恢复到最早未完成门禁；仅有文件或进度记录不能证明批准。

## Shared start-routing exploration

非空输入和初始化检查后、阶段 1 前，按 workspace `fp-explore loader` 传入下方 `start-routing` 块调用 `fp:fp-explore`（`fp-start` 仍负责 slug、分流与确认）：

<!-- fp-explore-invoke
profile: start-routing
objective: Establish current PRD and stage evidence, quick-versus-full routing evidence, implementation boundaries, and the minimum verified context reusable by the next phase for this request.
caller: fp-start
active-slug: <caller-resolved exact slug or empty>
caller-owned-context:
  - current user argument, explicit continuation facts, and already confirmed PRD facts
scope-include:
  - fp-docs/manifest.md when present
  - the exact candidate change directory only when fp-start already resolved one
  - requirement-related source, routes, interfaces, models, components, and tests
scope-exclude:
  - unrelated fp-docs/changes, archive, and history
budget-profile: standard
return-shape: profile-default
external-research: not-authorized
approved-research-boundary:
-->

### Quick handoff

依据 `start-active-stage` 与 `start-route-assessment`（advisory），适合小改动时说明理由并等待 explicit user choice；仅在用户明确选定 `fp-quick` 后才加载并通过 `start-reusable-context` 传递有界上游摘要（仅含已核实的事实、源码及测试位置、工作区状态、未查项与标注的推断；不传变更文档，且分流选择不替代 `fp-quick` 的内联计划批准）。

- **Full workflow handoff**：将 `start-reusable-context` 与已确认 PRD 完整交给 `fp-propose` 做 gap-only 补查。

---

## 阶段 1：理解需求 & 生成变更提案

【必须先加载】`fp-propose` skill，复用 fresh `start-reusable-context` 补查缺口，生成唯一 canonical proposal（`proposal.md` 或 `proposal/00-index.md` + fragments；`fp-propose` preserves the resolved proposal form）。

阶段完成检查：运行 `fp.mjs artifact validate` 与 `fp.mjs gate check-ledger --stage proposal` 核验 canonical 形态与 Impact owner 的 Handoff Decision Ledger / Pre-write Confirmation Evidence（任一 `placeholder`/`TBD`/`TODO`/`unknown`/generic `user answer`/bare `ID: user answer` 或 sample authorization 均返回 `fp-propose` 定点补齐 `P-NNN`）；展示 slug、路径与 Why/What Changes/Impact 摘要，明确询问确认。确认后输出 `✅ 提案已确认，进入设计阶段`。

---

## 阶段 2：技术方案设计

【必须先加载】`fp-brainstorm` skill，一次调用持续到适用设计文件写入并核验存在后才返回（前端 Figma 仅用本插件 `fp-figma`，禁止回退全局 `figma-to-vue`；方案遵循 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/ub-mode.md` Design 分支；按实际端生成 `design/00-index.md` 及每端唯一 canonical form）。

### No second design finalizer

设计生成与写入完全属于当前 `fp-brainstorm` 调用；返回后 `fp-start` 不得启动第二个设计收尾 Agent 或 Workflow，不得重扫代码、重推导或重写设计；有缺口返回同一 `fp-brainstorm` 定点补齐。

### Post-write artifact confirmation

- 用工具确认 `design/00-index.md` 及实际涉及端解析出的 small file 或 split `00-index.md` 存在（运行 `fp.mjs artifact validate`）。
- 运行 `fp.mjs gate check-ledger --stage design` 从每个 actual-end 的 unique detailed owner 解析 Decision Ledger 与 Pre-write Confirmation Evidence：每行终态且有来源/凭据，合并后为 globally unique D-NNN sequence，`Covered IDs` 恰好覆盖其台账行，`Outstanding blocking decisions` 为 `none`，含 concrete explicit write authorization 及 `Confirmed review revisions merged`；无效则保留已有 `review.md` 并返回 `fp-brainstorm` 定点补齐 `D-NNN`。
- 证据门禁全部通过后，才加载 `${CLAUDE_PLUGIN_ROOT}/skills/fp-design-review/SKILL.md` 生成 `fp-docs/changes/<slug>/review.md`，并展示评审结论、业务和技术主线、主要风险、建议评审顺序与入口路径。设计充分性检查失败时，按其缺失清单返回 `fp-brainstorm` 定点修订并重新确认；`fp-start` 和 `fp-design-review` 都不得编造缺失设计。
- 展示关键架构决策、改动模块、前端映射并明确询问用户是否确认设计。等待用户确认设计后，输出 `✅ 设计确认，进入计划阶段`，然后才进入阶段 3。

### Bookkeeping failure

Task/Todo 更新或记账失败不代表产物失败；以文件存在性与用户确认为准，不得据此启动收尾 Agent/Workflow。

---

## 阶段 3：生成执行计划

【必须先加载】`fp-plan` skill，按实际设计端生成唯一 canonical plan（后端 `tasks/plan-backend.md` 或 `tasks/backend/00-index.md`；前端 `tasks/plan-frontend.md` 或 `tasks/frontend/00-index.md`；仅双端存在时生成 `tasks/00-overview.md`）。

阶段完成检查：运行 `fp.mjs artifact validate` 核验互斥形态、manifest 顺序、唯一 `tasks`-kind owner、无环依赖与派生 overview；检查 Files/Reasoning/验证步骤及前端 Visual Checks（new-module 按 `frontend-reuse-contract.md` 在交付开头展示目录树与逐文件职责并纳入同一次确认）；明确询问确认。确认后输出 `✅ 计划确认，进入执行阶段`。

---

## 阶段 4：执行任务

### Default execution path

续办按 Resume boundary 沿用已批准执行方式。新执行默认：Load `fp-execute` by default after the plan is confirmed（`automationMode=full`；仅用户显式要求逐任务确认时用 `semi`）。Only use `fp-execute-sdd` when the user explicitly requests it（或要求 SDD / per-task fresh isolation）。

### SDD continuation mode gate

Ask this gate only after the user explicitly requests SDD，此时读取 `${CLAUDE_PLUGIN_ROOT}/skills/fp-start/sdd.md` 并等待明确选择。

执行要求：从已确认 task 文件执行（禁聊天摘要），Pre-flight Plan Review 后每任务完成 TDD、验证和一次 inline 自审，更新唯一 owner checkbox 与 `.fp-execute/progress.md`。Direct execution does not own a final review scope; load `fp-final-review` once after `fp-execute` returns，通过后提示 `/fp-archive`（若选 `fp-execute-sdd` 由其自身完成 final review）。

## 最终汇报

汇报已完成能力、修改/新增关键文件、验证命令与结果、未覆盖风险及是否建议 `/fp-archive`。
