---
name: fp-brainstorm
description: Use when an approved FeaturePilot proposal needs backend and/or frontend technical design before task planning.
---
## FeaturePilot workspace and information layer

插件资源锚定、`${CLAUDE_PLUGIN_ROOT}` 路径映射、共享 `fp.mjs` 脚本与缺失即停止规则见 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md`；不要在消费者项目中搜索 `skills/**`。

Read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md`, `${CLAUDE_PLUGIN_ROOT}/skills/_shared/artifact-layout.md`, `${CLAUDE_PLUGIN_ROOT}/skills/_shared/decision-ledger.md`, and `${CLAUDE_PLUGIN_ROOT}/skills/_shared/ub-mode.md` Design branch once before acting.
For a new frontend module, frontend refactor, or new frontend source files, read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/frontend-reuse-contract.md` once; derive source-backed reuse decisions before component questions and keep their single owner in frontend design (new-module directory confirmation belongs to Plan).
---

# FeaturePilot Brainstorm

基于已确认 proposal，通过 Socratic 问答和方案探索，在 `fp-docs/changes/<slug>/design/` 下为每个实际涉及端生成互斥（mutually exclusive）形式：`design/backend.md` 或 `design/backend/00-index.md`，`design/frontend.md` 或 `design/frontend/00-index.md`。

## 确定性脚本（优先执行）

```text
node "<plugin-root>/skills/_shared/scripts/fp.mjs" artifact resolve --change fp-docs/changes/<slug>
node "<plugin-root>/skills/_shared/scripts/fp.mjs" gate check-ledger --change fp-docs/changes/<slug> --stage proposal
node "<plugin-root>/skills/_shared/scripts/fp.mjs" artifact validate --change fp-docs/changes/<slug> --mode Producer
node "<plugin-root>/skills/_shared/scripts/fp.mjs" gate check-ledger --change fp-docs/changes/<slug> --stage design
```

## 流程

### 第一步：读取上下文

先运行 `fp.mjs artifact resolve` 与 `fp.mjs gate check-ledger --stage proposal` 解析已确认 proposal（检查 `proposal.md` 与 `proposal/00-index.md`；双形式阻塞，split 按 manifest 顺序读全部分片），复用 Impact owner Handoff Decision Ledger 中 `PRD-confirmed`、`code-verified`、`user-confirmed` 或 `not-applicable` 的事实。读取相关真实代码、测试、路由、模型、组件、API 与 `fp-docs/settings/`（不读历史 `changes/`/`archive/`；当前代码为最终实现事实来源）。

If the proposal Handoff Decision Ledger or its Pre-write Confirmation Evidence is missing or unresolved, return to `fp-propose` for targeted recovery confirmation; do not infer confirmation from files, summary, or agent recommendation.

#### 项目模型规范调查

仅当本次变更涉及数据库模型时执行。必须先读取目标项目真实代码再展示确认（设计阶段完成，`fp-design-review` 不重扫代码）。覆盖：
- 目标模型、公共基类、manager、mixin 和相邻版本模型；字段长度常量、字段类型、序列化惯例与字段与存储选择理由；
- 显式字段与继承字段及是否重复存储；逻辑模型与实际物理表；涉及关系型表结构变更时核对目标数据库、方言和版本/兼容模式；
- `null`/`blank`/默认值、索引、联合约束、排序、主要查询模式（过滤/排序/关联）及查询模式与索引映射；
- 审计、软删除和软删除后的唯一性含义、生命周期数据归属，以及模型元数据变化是否产生没有实际数据库收益的迁移。

任何持久化技术都必须把主要查询模式映射到索引或访问路径并用当前项目证据说明取舍，不得只列字段或索引而不解释读取、过滤、排序、关联与数据体积边界。

#### Django 条件化检查

仅当目标项目使用 Django 且本次涉及模型时执行：核对公共 Model/manager/mixin、abstract、proxy 和 multi-table inheritance 物理表、`verbose_name`、`` `choices` 是否进入 migration state ``（选项常变时把“模型层接受 migration”与“serializer/service 校验”交给用户确认，不得擅自统一选择）、JSONField/文本/压缩字段、联合索引左前缀、`Meta.ordering`（不替代显式 `order_by` 与唯一兜底键如 `id`，检查是否污染 `GROUP BY` 或索引）及软删除唯一约束占用。

非 Django 项目只执行对应 ORM 与 schema migration 检查，不生成 Django 专属内容。设计正文必须记录证据路径和最终结论；当前代码无法证明的新选择仍进入 Decision Ledger，不得把推荐写成 `code-verified`。

### 第二步：Socratic 问答 — 关键决策

**每次只问一个问题**（2-3 个按真实行为结果命名的选项 + “其他（请描述）”，遵循 `decision-ledger.md#可理解的决策问题`），等待用户回答后再问下一个。

**Decision Ledger 硬门禁：**
- 建立 design Decision Ledger，为 every unresolved architecture decision 及 form、exact target paths、conversion/removal 分配全局唯一 `D-NNN` decision ID（所有实际端共享 globally unique D-NNN sequence）。
- 继承上游终态保持 `PRD-confirmed` / `code-verified` / `user-confirmed` / `not-applicable`；新问题、冲突、歧义或仅有建议的项保持 `needs-user-confirmation`。agent recommendation 只是选项，is not user confirmation。
- 用户逐项带 ID 回答后更新会话台账；generic confirmation does not resolve `needs-user-confirmation`，`needs-user-confirmation blocks writing`。仅在全部 design-required 行终态、审阅完成且获 separate write authorization 后才写文件。

**JIT `fp-eli5` handoff（explicit-only JIT）：** 仅当用户显式要求图解当前架构决定/trade-off/章节/checkpoint 或接受建议时，读取 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/eli5-handoff.md`，加载 `fp:fp-eli5` 并传入（replace every <...> metavariable before invoking）：

```markdown
<!-- fp-eli5-handoff
caller: fp-brainstorm
topic: <exact current D-NNN/option/tradeoff/section>
active-slug: <exact current slug>
pending-gate: <exact D-NNN or section/pre-write gate>
allowed-sources:
  - <resolved proposal, inherited terminal decisions, verified code/settings, and current options/tradeoffs/content>
return-to: <fp-brainstorm + same D-NNN/checkpoint>
-->
```

图解不改 Decision Ledger status，也不替代确认或写入授权；返回后恢复原 `D-NNN`/checkpoint。

**后端维度（按需）：** 数据存储/缓存、关键算法/状态机/异步、API 与鉴权、集成边界、性能与安全。

**前端维度（仅涉及 UI 时）：**
- **唯一 Figma 入口**：仅使用本插件 `fp-figma`（禁全局 `figma-to-vue`），遵循 `fp-docs/settings/agent.md` 与 `fp-frontend-spec`；纯后端任务不启动视觉链路，设计阶段不改业务 UI，不提前启动 local viewer。
- **先复用已确认视觉来源**：若 proposal/PRD 已精确确认视觉来源且无冲突，直接继承终态，do not repeat the Figma question。仅当 inherited visual source is absent, conflicting, or ambiguous 时，最先询问下列问题：

- **【仅在视觉来源未确认时必问，且最先问】视觉来源决策**：创建或定位“视觉来源”对应的实际 `D-NNN`（保持 `needs-user-confirmation`）。
  - **为什么现在需要这个决定**：视觉来源必须在展开前端设计前确定，否则组件映射、布局与验收基准依赖未确认假设。
  - **会影响哪些设计产物或运行行为**：决定 `Visual Source`、`Figma 节点/页面`、`UI 组件树与 Figma 解析映射`、项目组件映射、Flex/Grid 容器规划与 `Visual Checks` 来源，以及运行时视觉一致性与维护方式。
  - **以 Figma 作为视觉来源**
    - 实际行为：通过本插件 `fp-figma` 拉取目标节点，提取设计事实并形成组件、布局与视觉验收映射。
    - 主要代价或风险：依赖有效链接、Figma MCP 与设计稿时效；设计稿过期或不可访问会降低可信度并增加映射维护成本。
  - **以用户提供截图作为视觉来源**
    - 实际行为：读取用户原图事实并以 UI/UX 规范补充，记录可确认与不可确认视觉点。
    - 主要代价或风险：缺少响应式、交互态与隐藏状态信息，未证明点需追问或后续验证，保真度受限。
  - **按 UI/UX 规则和相邻页面推导**
    - 实际行为：依据 `fp-frontend-spec` 和相邻真实页面推导组件、布局与检查项，不启动 Figma/截图链路。
    - 主要代价或风险：无专属视觉基准，保真度依赖相邻页面适用性并需随相邻模式同步维护。
  - **其他（请描述）**
  - **推荐**：推荐依据只使用已确认且可访问的证据（可访问且未过期的 Figma > 唯一可信用户原图 > UI/UX 规则推导；冲突时不代选）。请按实际 `D-NNN` 确认一个结果标签（Figma 附链接、截图说明提供方式、其他描述预期行为）。
  - **后续策略**：采用“以 Figma 作为视觉来源”→ 调 Figma MCP 及本插件 `fp-figma` 提取映射；采用“以用户提供截图作为视觉来源”→ 读原图事实；采用“按 UI/UX 规则和相邻页面推导”→ 写 `Visual Source: UI/UX spec + existing code` 与推导映射。
- 页面/视图：组件复用、状态管理、路由与权限守卫。

### 第三步：提出方案与 trade-off

提出 **2-3 个方案**、说明 trade-off 与推荐理由，等待用户按相关 `D-NNN` 确认。遵循 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/engineering-quality.md`（先给满足当前验收的最简单可行方案、优先复用，新增抽象/分层/依赖须有当前证据；有意延后复杂能力记入既有决策/风险 owner，不另建 debt 文件）与 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/ub-mode.md` Design 分支（先给数据形状与最小方案，再给目标结构并拆为可核验单元；改变已确认 proposal 时先入 Decision Ledger 确认）。

### 第四步：展示与分离技术设计 (前后端分离)

进入逐节展示前先读取 `${CLAUDE_PLUGIN_ROOT}/skills/fp-brainstorm/design-template.md` 确定落盘骨架与结构化载体（架构图、目录树、调用链、模型与 SQL、接口清单、状态流转表、前端交互表），实现“所见即所落”。按实际涉及端生成：`design/backend.md` 或 `design/backend/00-index.md`、`design/frontend.md` 或 `design/frontend/00-index.md`，以及始终创建的 `fp-docs/changes/<slug>/design/00-index.md`（直接链接实际端的 canonical entry，不经由摘要中转；无前端范围不建前端产物）。

#### Canonical design layout & Historical layout blocker

- 默认选择 small form；仅预计超过 500 行（500 lines）或 30,000 字符（30,000 characters）、用户明确批准 split form 或目标项目设置明确要求 split form 时才拆分（多子域仅用于已选 split 边界，不单独触发拆分；禁止先写 monolith 再切割）。展示前若预估超过 **400 行**或 **24,000 字符**，提前提示并经 `D-NNN` 批准 split form，不得落盘时有损压缩。
- Small form 与 split form 互斥（mutually exclusive）；split end-local `00-index.md` 用 `| Order | File | Kind | Owns |` manifest 仅管 ownership metadata，每文件 ≤500 lines / ≤30,000 characters；详细契约各归唯一 detailed owner。
- 仅检查 current slug 的 exact paths（禁止写根目录历史路径或递归扫描历史/归档）：发现 historical file 或 dual structure 立即阻塞，不读正文；迁移须 explicit approval、转移唯一内容、验证并移除 obsolete path。

前端设计须在唯一 detailed owner 中恰含一次 `#### Visual Source`、`#### UI 组件树与 Figma 解析映射`、`#### Visual Checks`（split index 仅记 ownership metadata）。每个 actual-end detailed owner 须填 `设计范围适用性`（必填范围有 owner 与证据；不适用条件范围标 `N/A` + 证据化理由）。

后端数据模型适用时，逐节确认须展示 `数据模型变更与 SQL`（按物理表列字段、索引、约束及模型级逻辑或元数据变更前后与依据；有关系型变更时按目标库/方言展示 `sql` 草案，DDL 语法完全一致的数据库合并展示 1 份共用 SQL，有差异单独展示，仅评审不执行；仅逻辑/元数据变化写明无表结构变更；方言未定先按 `D-NNN` 补齐）。代码草图保留工程质量契约要求的 docstring 与必要注释。逐节展示后等待用户确认并更新 `D-NNN`。

#### 审阅期修订合入闭环

逐节审阅期间，将用户每项修改即时登记为审阅期修订清单（Confirmed Revisions：`R-01`、章节、关联 `D-NNN`、修订要点、受影响前序章节），修订后回显关键片段并同步联动前序章节；请求写入授权时汇总展示全部 Confirmed Revisions（无修订写 `none`）。

#### Pre-write content confirmation & No second design finalizer

本处确认是写入前内容确认（非 `fp-start` 写后产物确认，不授权计划阶段）。`fp-brainstorm` 是设计生成与写入唯一所有者：不得把已确认决策交给额外收尾 Agent 或 Workflow 重扫、重写或多轮交叉验证；确需核验仅对当前 slug 做一次有界检查。

### 第五步：写入设计文件

写入前须全部满足：提出 2-3 个方案；每个 design-required decision ID 都是 `PRD-confirmed`、`code-verified`、`user-confirmed` 或 `not-applicable` 且含来源与凭据（generic confirmation does not resolve）；按模板逐节确认且全部 Confirmed Revisions 已确认合入；完成 **Pre-write gate includes design index**（the explicit pre-write gate covers selected form, exact target paths, `design/00-index.md` direct entries, and any obsolete path approved for removal）并取得 separate write authorization。`needs-user-confirmation blocks writing`。

全部满足后才读取 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/document-style.md`（若因续办未读则先读 `${CLAUDE_PLUGIN_ROOT}/skills/fp-brainstorm/design-template.md`），直接按已确认逐节内容与 Confirmed Revisions 组装落盘，补齐各 actual-end unique detailed owner 的终态 `### Decision Ledger`、`### Pre-write Confirmation Evidence`（含 `Confirmed review revisions merged`）与 `### 设计范围适用性`（不得抛弃已确认章节从对话重新全文起草，不得删减高可读性载体，不持久化 `needs-user-confirmation`，各 owner `Covered IDs` 精确匹配自身行）。

#### Post-write handoff & Resume boundary

写后运行 `fp.mjs artifact validate --mode Producer` 与 `fp.mjs gate check-ledger --stage design`：Post-write verification rejects dual forms, indirect change-index links, incomplete manifests, duplicate visual ownership, hard-limit violations, and residual obsolete paths，同时核对模型变更/SQL、Confirmed Revisions 已真实合入且无旧口径残留。报告写入路径与修订条数并输出 `✅ 设计文件已写入，返回 fp-start 进行产物核验与确认`（不得启动 `fp-plan`）。

恢复中断 brainstorm 时，只解析当前 slug 的 proposal、`design/00-index.md` 及每端 exact small/split path；先校验已有 canonical form 与台账证据，缺失/未终态回到对应 `D-NNN`，遇到未授权 dual form、historical path 或 partial conversion 立即停止并请求迁移确认。
