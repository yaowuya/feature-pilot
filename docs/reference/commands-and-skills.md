# FeaturePilot 命令与技能参考

FeaturePilot 的公开入口按“你现在要解决什么问题”组织。Claude Code 使用 `/fp-*` 命令；Cursor 与 Antigravity 使用同名原生 skill；Codex 与 DeepSeek Harness 把这些名称当作工作流标签，并加载对应的 `fp:*` skill。

命令文件是薄入口，真正的流程、门禁和恢复规则由 `skills/` 中的同名 skill 负责。本文帮助人选择入口，不替代运行时契约。

## 从你的问题出发

| 我现在需要…… | 推荐入口 | 结果 |
|---|---|---|
| 快速了解仓库现状、调用链或方案差异 | `fp-explore` | 只读事实与选项，不推进开发流程 |
| 把复杂概念讲给零基础读者 | `fp-eli5` | 直接展示中文图解，默认不写仓库 |
| 初始化或刷新 FeaturePilot 工作区 | `fp-init` | 最小 `fp-docs/manifest.md`，其他信息按批准创建 |
| 已 init，只想补建或刷新原型基座 | `fp-prototype-init` | 同框架、全 Mock 的独立基座，不重跑信息层初始化 |
| 把模糊想法澄清成 PRD | `fp-prd` | 经产品访谈和确认的 PRD；原型需用户显式选择 |
| 从 PRD 或需求启动完整开发 | `fp-start` | 提案、设计、计划、执行、终审与归档主线 |
| 快速完成一个小而明确的修改 | `fp-quick` | 跳过完整文档链，但保留探索、确认与验证 |
| 提交代码，或审查后提交当前代码 | `fp-commit` | 检查规范、修复问题并提交；显式 auto 按用户选定的合并目标推送并创建未合并的 PR/MR |
| 将版本分支合入另一分支，再同步到个人分支 | `fp-merge` | 按指定方向预演或执行本地合并，逐段核验结果 |
| 根据 Figma 改造 UI | `fp-figma` | 设计映射、实现、视觉与能力证据 |
| 从已确认设计准备开发评审 | `fp-design-review` | 独立可读的完整 review.md 评审文档 |
| 审计或实施达梦、OceanBase 适配 | `fp-db-adapter` skill | 两阶段数据库适配方案、确认、实施与验证 |
| 提升单元测试覆盖率 | `fp-coverage` | 冻结口径、分批补测、完整验证 |
| 审查大型模块并受控修复 | `fp-module-review` | 稳定 Finding、分 wave 审查与批准后修复 |
| 做归档前整分支终审 | `fp-final-review` | 只读覆盖、范围、证据和风险判定 |
| 归档已完成变更 | `fp-archive` | 移动完整变更目录并更新历史 |

## 完整命令表

`fp-prd` 的公开触发契约是：Use fp-prd only when the user explicitly invokes /fp-prd or $fp-prd, or explicitly asks to create, write, revise, or complete a PRD or product requirements document.

| Claude Code 命令 | 对应 skill | 何时使用 |
|---|---|---|
| `/fp-init` | `fp-init` | 第一次采用 FeaturePilot，或刷新已有信息层与可选 CodeGraph |
| `/fp-prototype-init [app-id 或 app-root]` | `fp-prototype-init` | 单独创建、复用或刷新前端原型基座；不需要重跑 fp-init |
| `/fp-explore <问题>` | `fp-explore` | 在选择流程或修改代码前调查事实、行为、约束、风险与方案 |
| `/fp-eli5 <主题>` | `fp-eli5` | 明确需要零基础专业图解时；默认直接展示，不依赖原始 HTML 标签或 Mermaid，默认不写仓库；只有显式要求且宿主支持时才使用专用网页图解 |
| `/fp-prd <想法>` | `fp-prd`、`fp-prd-grill-me` | 明确要创建、编写、修订或补全 PRD 时 |
| `/fp-start <slug 或需求>` | `fp-start` | 执行从提案到归档的完整主线，或恢复中段产物 |
| `/fp-quick <需求>` | `fp-quick` | 单一模块内的小功能、局部 bugfix、文案或状态微调 |
| `/fp-commit [auto]` | `fp-commit` | 审查修复后提交；显式 auto 推送并向用户选定的合并目标创建 PR/MR，不自动合并 |
| `/fp-merge <合并说明>` | `fp-merge` | 预演、执行或恢复本地分支合并。例如「只预演 release/old → release/next」或「把 release/old 合到 release/next，再合到 dev/topic」。默认不推送 |
| `/fp-figma <Figma node URL>` | `fp-figma` | 从可信 Figma 节点实现或完善当前项目 UI |
| `/fp-design-review <slug>` | `fp-design-review` | 从已确认设计生成或刷新开发设计评审入口 |
| `/fp-coverage <目标>` | `fp-coverage` | 提升 line、branch、function、statement 或组合覆盖率 |
| `/fp-module-review <范围>` | `fp-module-review` | 持续审查一个大型功能模块或多个相关模块 |
| `/fp-final-review <slug>` | `fp-final-review` | 实现完成后、归档或合并前进行整分支只读审查 |
| `/fp-archive <slug>` | `fp-archive` | 所有适用门禁通过后归档变更并更新 history |

`fp-db-adapter` 当前是 model-discoverable 专项 skill，不提供独立 `commands/fp-db-adapter.md`。直接说明“审计/规划/实施达梦或 OceanBase 数据库适配”即可触发；它始终先输出完整方案，再等待确认实施。

## 命令与技能如何配合

### Claude Code

`commands/fp-*.md` 只负责接收参数、加载同名 skill 和保留必要 gate checksum。不要把 command 文件当作完整手册；skill 才拥有实际步骤与完成条件。

### Codex 与 DeepSeek Harness

`/fp-*` 是工作流标签，而不是 Claude Code 风格的斜杠命令实现。安装后可以直接要求运行时使用 `fp:fp-start`、`fp:fp-prd` 等 skill。根目录 `AGENTS.md` 是 Codex fallback router，会把意图映射到同一套 `skills/`。

### Cursor

在聊天框输入 `/`，选择 `fp-start`、`fp-prd` 等原生 skill；也可用自然语言明确要求使用对应 skill。Cursor manifest 直接指向共享 `skills/`，通过 `commands: []` 排除 Claude 的薄命令适配器，因此无需为每个入口维护一份 Cursor command。上方“Claude Code 命令”表描述的是 Claude 命令文件；Cursor 从对应 skill 获得流程，`fp-db-adapter` 等没有 Claude command 文件的技能也可被发现。[Cursor skill 调用说明](https://cursor.com/docs/skills#how-skills-work)

Cursor 的路径适配 rule 帮助把共享资源定位到实际插件根目录；它不替代 skill 的确认、执行和验证要求。安装与加载检查见 [Cursor 安装指南](../getting-started.md#cursor)。

### Antigravity

Antigravity 通过 `.antigravity-plugin/plugin.json` 直接发现共享 `skills/` 与 `rules/AGENTS.md`，可输入 `/fp-init`、`/fp-start` 等短名称或自然语言调用，也可发现 `fp-db-adapter` 等专项技能。`rules/AGENTS.md` 负责 `${CLAUDE_PLUGIN_ROOT}` 路径解析、>24,000 字节大文件 skill 完整读取以及子代理/浏览器映射。安装与核验见 [Antigravity 安装指南](../getting-started.md#antigravity)。

### 内部子技能

以下 skill 通常由主流程按需加载，而不是用户直接选择：

- `fp-propose`：生成并确认 proposal；
- `fp-brainstorm`：生成后端或前端技术设计；
- `fp-plan`、`fp-plan-backend`、`fp-plan-frontend`：生成细粒度执行计划；
- `fp-frontend-spec`：加载目标项目的前端视觉和交互规则。

它们保留独立职责，但完整流程统一从 `fp-start` 进入和恢复。

### 共享确定性脚本（`fp.mjs`）

各流程把可机械判定的检查委托给 `skills/_shared/scripts/fp.mjs`（零依赖 Node.js >= 18 CLI），包括 canonical small/split 布局与依赖环校验、Decision Ledger 与归档门禁、SDD 审查/dispatch 与 Scope Matrix 核验、Git 提交与合并预检、工作区与环境探测、原型结构与 `.gitignore` 保护、UI/E2E 证据与零 Mock 扫描以及覆盖率报告解析。脚本默认只读，需写入时仅在用户确认后显式传 `--apply`；若本机无 Node.js，则不自动安装并回退到原有契约规则。

## 默认 direct 与显式 SDD

计划确认后，默认执行入口是 `fp-execute`：在当前上下文按任务执行 TDD，并做一次 inline 自审。

只有出现以下任一明确条件时，才选择 `fp-execute-sdd`：

1. 用户明确要求 SDD、fresh implementer/reviewer 或任务隔离；
2. 已有 `.fp-execute/progress.md` 记录需要恢复的 SDD 执行。

任务数量、改动规模、模块跨度或风险本身不会自动切换到 SDD。SDD 模式提供 serial implementer、fresh review、证据包、有界修复和中断恢复，但仍执行同一份已确认计划。

## 专项流程

### 本地分支合并

例如「合并 `develop/3.9` 到当前分支」，默认三步：

1. **检查现场**：核对两个本地分支、工作区和进行中的 Git 操作。
2. **更新本地源分支**：从确定的远端抓取最新的 `develop/3.9`。本地只落后就更新，已同步就跳过，领先或分叉就停下，不覆盖独有提交。明确说「仅用本地」则不抓取。
3. **执行普通合并**：把更新后的本地 `develop/3.9` 合入目标。Git 决定是否快进或创建合并提交。有冲突时解决能确定的取舍，再完成同一次合并。无法安全判断取舍或需扩大范围时，保留现场并请你确认。成功后留在目标分支。

普通合并不主动跑测试、lint 或构建。项目强制检查和 Git 钩子仍生效。若还要先将目标更新到它的上游，请明确说明。

`/fp-merge release/old → release/next → dev/topic` 逐段合入。第二段使用第一段核实后的本地提交，即使远端分支还没更新。

- **只预演**不会写原仓库。需要刷新远端或模拟多段时，在获准的独立副本操作。没有条件完整预演时会说明哪些结果尚未验证。仅允许快进时，遇到分叉就停止后续推演。
- **先不要提交**会保留待检查的合并现场。即使可以快进，也不直接移动目标分支。已经合入的内容不会重复合并。
- **继续上次合并**先核对分支、父提交及你新增的改动，按实际进度继续解冲突、验证或交接。选择只解冲突时不会提交。

本地合并不授权推送或平台合并。提交前检查见 [fp-commit 用户指南](../user_guide/fp-commit.md)。

### 提交与 PR/MR

`fp-commit` 在入口一次性选择执行终点、推送目的地、PR/MR 目标与合并意向，再核对规范、审查修复并执行已选步骤。普通模式不重复询问已选项，最终合并仍需检查通过后的明确确认；显式 `auto` 创建 PR/MR 后停止。适用条件、规范沉淀与停止边界见 [fp-commit 用户指南](../user_guide/fp-commit.md)。

选择创建 GitLab MR 时，先查同源开放请求。同目标复用；没有时默认在首次推送中使用 Git push options 创建，不要求 GitLab API。目标冲突、无法核实或创建失败时才询问处理方式。创建请求不等于合并，GitHub PR 流程不变。

最终暂存内容有 Django 模型变更或新增 migration 时，`fp-commit` 调用 `fp-db-adapter`，分别审计达梦和 OceanBase。发现适配缺口时暂停提交，待用户确认完整方案后才实施适配。

### 需求与完整开发

阅读 [初始化、PRD 与完整主线](../user_guide/init-prd-start.md)，了解 `fp-init → fp-prd → fp-start` 的使用方式、原型显式选择和各阶段确认。

### 覆盖率提升

`fp-coverage` 会先冻结项目现有统计口径，再按 owner batch 补测；完成需要 fresh full-suite 成功和 exact coverage 达标。详细状态、证据目录、bootstrap 与恢复规则见 [覆盖率用户指南](../user_guide/fp-coverage.md)。

### 大型模块审查

`fp-module-review` 使用稳定 Finding ID 和分 wave 进度；行为变化必须逐项批准后才能修复。详见 [模块专项审查指南](../user_guide/fp-module-review.md)。

### Figma 与设计评审

- `fp-figma` 面向可信 Figma node，保留既有行为并建立视觉、能力和 E2E 证据；
- `fp-design-review` 先核对 canonical design 是否足够评审，再生成独立可读的完整 `review.md`；信息不足时返回 `fp-brainstorm` 定点修订，不在评审阶段重新设计；
- UI/E2E 与 Figma 的专业证据边界见 [架构与产物参考](architecture-and-artifacts.md)。

FeaturePilot 生成面向人阅读的叙述性文档和文字报告时，统一遵循仓库内共享文档风格契约，包含用户给出的六条简明写作规则。仅在实际准备输出文档时按需加载，不在探索、访谈或只读检查阶段预读；既有事实、精确技术内容和固定 schema 不因文风而改变。

`review.md` 是独立可读的完整评审文档。

### 数据库适配

`fp-db-adapter` 支持 Django/Python SaaS 的达梦与 OceanBase 审计。阶段一只读扫描并输出文件级方案，阶段二仅在用户确认当前完整方案后实施；静态检查不会被描述为目标数据库实连通过。

### 最终审查与归档

`fp-final-review` 检查完整分支、canonical artifact、任务 owner、命令安全和适用的 UI/Figma 证据。`fp-archive` 只消费已通过且覆盖当前快照的终审结果，再请求移动确认。

## 下一步

- [安装、更新与运行时同步](../getting-started.md)
- [架构与产物参考](architecture-and-artifacts.md)
- [返回项目首页](../../README.md)
