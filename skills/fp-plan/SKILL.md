---
name: fp-plan
description: Use when coordinating FeaturePilot task plan generation after proposal and design files are confirmed, especially when deciding whether to invoke backend and/or frontend planning skills.
---
## FeaturePilot workspace and information layer

插件资源锚定、`${CLAUDE_PLUGIN_ROOT}` 路径映射、共享 `fp.mjs` 脚本与缺失即停止规则见 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md`；不要在消费者项目中搜索 `skills/**`。

Read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md` and `${CLAUDE_PLUGIN_ROOT}/skills/_shared/artifact-layout.md` once before acting.
---

# FeaturePilot Plan

`fp-plan` 是计划阶段调度入口：解析已确认设计与提案、按实际范围调度 `fp-plan-backend` / `fp-plan-frontend`、核验输出并交用户确认。

## 确定性脚本（优先执行）

```text
node "<plugin-root>/skills/_shared/scripts/fp.mjs" artifact resolve --change fp-docs/changes/<slug>
node "<plugin-root>/skills/_shared/scripts/fp.mjs" artifact validate --change fp-docs/changes/<slug> --mode Producer
node "<plugin-root>/skills/_shared/scripts/fp.mjs" artifact sync-overview --change fp-docs/changes/<slug> [--apply]
```

## Canonical input resolution & Historical layout blocker

运行 `fp.mjs artifact resolve` 以 canonical-first Consumer 解析：
- Resolve the proposal representation before reading either form：检测 `proposal.md` 与 `proposal/00-index.md`，拒绝双形式或 indexless 目录为 structural conflict，读取 small file 或按 complete manifest order 读取全部 split fragments。
- 对每个设计端检测 `design/<end>.md` 与 `design/<end>/00-index.md` 双候选；任一端存在时须有 `design/00-index.md` 精确匹配；拒绝 dual、indexless、unindexed fragment、duplicate owner 或 historical paths（变更根旧 `design-backend.md` / `design-frontend.md` 直接阻塞，须明确批准迁移并删除旧路径后才可规划）。

若无任何端 canonical 设计产物则停止；任务切片沿用已确认设计的数据形状与可核验单元。

## Canonical task layout

每端写作前选择互斥（mutually exclusive）唯一形态：
- Backend: small `tasks/plan-backend.md` **or** split `tasks/backend/00-index.md` plus its indexed fragments.
- Frontend: small `tasks/plan-frontend.md` **or** split `tasks/frontend/00-index.md` plus its indexed fragments.

For each planned end, default to the small form while expected to fit within 500 lines and 30,000 characters; select split form only when expected to exceed either limit, user explicitly approves split form, or an applicable target-project setting explicitly requires it. Task groups and ownership domains define fragments only after split form has been selected. Split 端用 `| Order | File | Kind | Owns |` manifest（`context` / `interface` / `tasks` / `coverage` 唯一归属；仅 small plan 或 `tasks`-kind fragment 拥有唯一稳定 `backend-NNN`/`frontend-NNN` checkbox）。仅拆分或双端存在时才读 `${CLAUDE_PLUGIN_ROOT}/skills/fp-plan/task-layout-template.md`。`tasks/00-overview.md` exists exactly when both backend and frontend plans exist; A single-end plan never has an overview。

## Information-layer planning gate & 调度规则

读取 `fp-docs/manifest.md`（若存在）及本次相关 settings/intel（intel 仅导航，实事回到代码核实）；影响接口/权限/安全/框架/视觉的 unresolved Unknown 阻塞规划。

1. 确保 `fp-docs/changes/<slug>/tasks/` 存在。
2. 存在后端设计入口 → 加载 `fp-plan-backend`；存在前端设计入口 → 加载 `fp-plan-frontend`；不存在某端则跳过，不建占位文件。
3. Pass the resolved logical proposal content, resolved logical design content, canonical entrypoint, mode, and ordered fragment paths to each child planner. 子 planner 写入前须对照磁盘复核。
4. 仅双端都有计划时，用 `task-layout-template.md` 写入 `tasks/00-overview.md`（仅 canonical entries、真实跨端依赖边/阶段与从 owner checkboxes 派生的 progress totals）。

## 完成检查与确认

运行 `fp.mjs artifact validate --change fp-docs/changes/<slug> --mode Producer` 一次性核验互斥形态、manifest 完整性、每文件 ≤500 lines / ≤30,000 characters、唯一 `tasks`-kind owner、端内/跨端无环依赖及双端 overview 派生进度一致性。汇报计划路径、调用/跳过端及 task owner 与跨端依赖摘要。

### JIT `fp-eli5` handoff

This is an explicit-only JIT path. 若用户显式要求通俗解释计划/task ownership/依赖或接受图解建议，读 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/eli5-handoff.md`，加载 `fp:fp-eli5` 并传入（replace every <...> metavariable before invoking）：

```markdown
<!-- fp-eli5-handoff
caller: fp-plan
topic: <exact current plan/task ownership/dependencies>
active-slug: <exact current slug>
pending-gate: <exact explicit plan confirmation prompt>
allowed-sources:
  - <confirmed proposal/design, canonical plan entries, task-owner files, dependencies, and completion-check summary>
return-to: <fp-plan + explicit plan confirmation>
-->
```

图解不改计划或跳过确认。若前端为 `new-module`，按 `frontend-reuse-contract.md` 在交付开头直接展示目录树与逐文件职责并纳入同一次 Plan 确认。明确询问用户确认计划（未确认禁改业务代码或进入执行）；确认后输出 `✅ 执行计划已确认，进入执行阶段`。

执行入口：推荐使用 `fp-execute` 在当前上下文直接完成计划；只有用户明确要求 `fp-execute-sdd`、SDD 或多代理隔离执行时才切换，自动化模式由外层 `fp-start` 阶段 4 裁决。
