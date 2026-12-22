---
name: fp-brainstorm
description: Use when an approved FeaturePilot proposal needs backend and/or frontend technical design before task planning.
---
## FeaturePilot workspace and information layer

插件资源锚定、`${CLAUDE_PLUGIN_ROOT}` 路径映射与缺失即停止规则见 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md`；不要在消费者项目中搜索 `skills/**`。

Read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md` once before acting; it owns root resolution, `fp-docs/manifest.md` read order, lazy context, stale-intel evidence, precedence, neutrality, compatibility, and artifact ownership. Read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/artifact-layout.md` before resolving proposal or design artifacts; it owns canonical form selection, split manifests, hard limits, conversion, and historical-layout rejection. Read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/decision-ledger.md` before architecture questions; it owns the Decision Ledger status set, per-item confirmation, separate write authorization, persisted terminal evidence, and recovery behavior. Read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/ub-mode.md` Design branch before comparing options or writing the technical design.
For a new frontend module, frontend refactor, or new frontend source files, read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/frontend-reuse-contract.md` once; derive the source-backed reuse decisions before component questions and keep their single owner in frontend design. New-module directory confirmation belongs to Plan, not this design interview.
---

# FeaturePilot Brainstorm

你正在帮助用户做技术方案设计。基于已确认的 proposal，以及可选的 delta spec，通过 Socratic 问答和方案探索，在 `fp-docs/changes/<slug>/design/` 下为每个实际涉及端生成一种互斥（mutually exclusive）形式：`backend.md` 或 `backend/00-index.md`，`frontend.md` 或 `frontend/00-index.md`。

## 流程

### 第一步：读取上下文

【立即用工具执行】读取以下文件，理解功能范围与行为契约：
- 按 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/artifact-layout.md` 解析已确认 proposal：检查 `fp-docs/changes/<slug>/proposal.md` 与 `proposal/00-index.md`；双形式直接阻塞，split form 严格按 manifest 顺序读取全部已列分片；同时读取 Impact owner 的 Handoff Decision Ledger，复用其中 `PRD-confirmed`、`code-verified`、`user-confirmed` 或 `not-applicable` 的范围事实，不重复提问
- 读取与本次需求相关的真实代码、测试、路由、模型、组件和 API；以当前代码为准，同时确认现有框架能力与项目 docstring/注释约定，作为共享工程质量契约的应用依据

#### 项目模型规范调查

仅当本次变更涉及数据库模型时执行。`fp-brainstorm` 必须读取目标项目的真实代码，再展示和确认模型设计；设计阶段完成调查，`fp-design-review` 不重复扫描代码。

调查至少覆盖：

- 目标模型、公共基类、manager、mixin 和相邻版本模型；
- 字段长度常量、字段类型和序列化惯例，以及字段与存储选择理由；
- 显式字段与继承字段，以及是否重复存储；
- 逻辑模型与实际物理表；
- 涉及关系型表结构变更时，从生效配置和现有迁移核对目标数据库、方言和影响语法的版本或兼容模式；
- `null`、`blank`、默认值、索引、联合约束和排序；
- 主要查询模式、过滤/排序/关联字段，以及查询模式与索引映射；
- 审计、软删除和软删除后的唯一性含义；
- 发布、下线、调试等生命周期数据的归属；
- 模型元数据变化是否产生没有实际数据库收益的迁移。

任何持久化技术都必须把主要查询模式映射到索引或访问路径，并用当前项目证据说明字段/存储取舍；不得只列字段、索引或存储类型而不解释其服务的读取、过滤、排序、关联和数据体积边界。

#### Django 条件化检查

仅当目标项目使用 Django 且本次涉及模型时，继续检查：

- 公共 `Model`、manager 和 mixin 已提供的字段与查询行为；
- abstract、proxy 和 multi-table inheritance 创建的物理表；
- `verbose_name` 是否符合当前项目惯例；
- `choices` 是否进入 migration state；选项经常变化时，必须把“模型层接受 migration”与“serializer/service 校验”作为真实选项交给用户确认，不得擅自统一选择；
- `JSONField`、文本字段或压缩字段是否符合数据体积与读取方式；
- 联合索引左前缀是否已覆盖单列查询；
- `Meta.ordering` 的隐式影响：不把 `Meta.ordering` 当作业务排序契约替代查询侧显式排序；核对已有基类或模型的 `Meta.ordering` 是否污染 `GROUP BY`、无关查询或索引调优，顺序敏感查询须明确显式 `order_by` 与唯一兜底键（如 `id`）；
- 软删除记录是否继续占用唯一约束，以及该行为是否符合业务含义。

非 Django 项目只执行对应 ORM 与 schema migration 检查，不生成 Django 专属内容。

设计正文必须记录证据路径和最终结论。当前代码无法证明的新选择仍进入 Decision Ledger；不得把推荐写成 `code-verified`。

If the proposal Handoff Decision Ledger or its Pre-write Confirmation Evidence is missing or unresolved, the proposal is not a confirmed design input: return to `fp-propose` for targeted recovery confirmation. Do not infer confirmation from its files, summary, or agent recommendation.

读取 `fp-docs/settings/` 中与当前阶段相关的客户配置；不要读取历史 `fp-docs/changes/` 或 `fp-docs/archive/` 作为设计依据。当前代码仍是最终实现事实来源。

### 第二步：Socratic 问答 — 关键决策

**每次只问一个问题**，等待用户回答后再问下一个。每个问题提供 2-3 个选项 + "其他（请描述）"。

**Decision Ledger 硬门禁：**
- 先建立 design Decision Ledger。每个尚未由 proposal、PRD 或当前代码精确证明、且会影响架构、数据、接口、权限、安全、状态、视觉来源、form、exact paths 或 conversion/removal 的活动项，都必须有 `D-NNN` decision ID；every unresolved architecture decision 不得遗漏或由助手默认补全。所有实际端共享 globally unique D-NNN sequence，不得在不同 detailed owner 中复用。
- 上游已确认的需求保持其来源：`PRD-confirmed`、`code-verified`、`user-confirmed` 或 `not-applicable`。新问题、冲突、歧义和仅有建议的项必须为 `needs-user-confirmation`。agent recommendation 只能作为选项，is not user confirmation。
- 每次用户回答后，记录对应 decision ID、选择、Source 和 Evidence / explicit confirmation。generic confirmation does not resolve `needs-user-confirmation`；同一条消息可以确认多项，但必须逐一列出 ID 与选择。
- form、exact target paths、conversion/removal 也必须成为 design-required 台账行。只有所有 design-required 行终态后，才可进入写入前授权。

**JIT `fp-eli5` handoff：**

This is an explicit-only JIT path. 仅当用户显式要求解释当前架构决定、trade-off、设计章节、pre-write checkpoint，或明确接受一次图解建议时，读取 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/eli5-handoff.md`，加载 `fp:fp-eli5`，并传入。Before invoking, replace every <...> metavariable with the current session's exact value; never send an unresolved metavariable.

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

图解不得改变任何 Decision Ledger status，不得把 agent recommendation 当 user confirmation，不得替代章节审阅、form/exact-path/conversion 决策或 separate write authorization。返回后恢复同一 `D-NNN`/checkpoint 并等待用户显式答复。

问题维度（根据功能范围选择，不必全问）：

**后端维度：**
- 数据存储方案（DB 结构、是否需要缓存）
- 关键算法 / 状态机 / 异步任务方案
- API 风格与鉴权方式
- 与现有模块的集成边界
- 性能与安全考量

**前端维度（如功能涉及 UI）：**

> **⚠️ 涉及前端 UI 时，必须加载并遵循以下 skill（作为设计约束）：**
> - **Figma 入口必须唯一**：凡是涉及 Figma 链接、截图还原、设计稿解析，**只允许使用本插件内的 `fp-figma` skill**；**禁止使用全局 `figma-to-vue` 或其他同类 skill**，避免规范分叉。
> - `fp-docs/settings/agent.md` — 可选项目配置；如其中声明组件库、设计系统或组件映射，必须优先遵循；确实无对应组件才允许自行封装，并在 design 文档中注明原因
> - `fp-frontend-spec` skill — 色彩 token、排版字号、表单校验时机、表格操作、按钮规则等 UI/UX 规范
> canonical frontend design 的详细内容所有者中，所有颜色、尺寸、交互行为必须引用规范中的值，不得自行发明。
>
> **Just-in-time Visual 使用原则（只在需要时打开视觉链路）：**
> - 只有当本次需求实际涉及 UI、Figma、截图还原、视觉走查或用户明确要求视觉验收时，才进入 Figma / browser / local viewer / 截图链路；纯后端、纯接口、纯脚本任务不得为了“完整流程”启动视觉工具。
> - 设计阶段只提取视觉事实与约束：Figma 节点、截图事实、现有页面视觉模式、项目组件映射、布局策略和 Visual Checks；不得在 brainstorm 阶段直接修改业务 UI 代码。
> - 若没有 Figma 或截图，Visual Checks 必须来源于 `fp-frontend-spec` 和相邻真实页面，不允许凭感觉补颜色、间距、交互。
> - 若后续计划/执行需要本地预览，只允许在实现到可运行页面后按 Visual Checks 做最小必要验证；不要提前启动 local viewer。

- **先复用已确认视觉来源**：若 proposal Decision Ledger 或 PRD 已精确确认 Figma 链接、无 Figma 或截图来源，且与当前范围不冲突，将它记录为对应 `D-NNN` 的继承终态并直接应用该策略；`do not repeat the Figma question`。只有当 `inherited visual source is absent, conflicting, or ambiguous` 时，才创建 `needs-user-confirmation` 行并询问下列问题。
- **【仅在视觉来源未确认时必问，且最先问】视觉来源决策**：先创建或定位“视觉来源”对应的实际 `D-NNN`；新建行保持 `needs-user-confirmation`。提问时使用实际 ID，不得用泛化确认替代该行的选择。
  - **为什么现在需要这个决定**：视觉来源必须在展开前端设计前确定，否则组件映射、布局和验收基准会依赖未经确认的假设。
  - **会影响哪些设计产物或运行行为**：该选择决定 `Visual Source`、`Figma 节点/页面`、`UI 组件树与 Figma 解析映射`、项目组件映射、Flex/Grid 容器规划和 `Visual Checks` 的证据来源，也影响实现后的运行时视觉一致性与后续维护方式。
  - **请选择一个结果标签**：
    - **以 Figma 作为视觉来源**
      - 实际行为：确认后通过本插件内 `fp-figma` 拉取可访问的目标节点，提取设计事实并形成组件、布局和视觉验收映射。
      - 主要代价或风险：依赖有效链接、Figma MCP 访问和设计稿时效；设计稿过期或节点不可访问时会降低结论可信度并增加映射维护成本。
    - **以用户提供截图作为视觉来源**
      - 实际行为：确认后读取用户提供的原图，以截图中的可见事实为主、UI/UX 规范为补充，记录可确认与不可确认的视觉点。
      - 主要代价或风险：截图通常缺少响应式、交互态和隐藏状态信息，无法证明的部分仍需追问或在后续验证，视觉还原可能受限。
    - **按 UI/UX 规则和相邻页面推导**
      - 实际行为：确认后以 `fp-frontend-spec` 和相邻真实页面为证据推导组件、布局和检查项，不启动 Figma 或截图链路。
      - 主要代价或风险：没有功能专属视觉基准，保真度取决于相邻页面是否适用；相邻模式变化时需同步维护推导结果。
    - **其他（请描述）**
  - **推荐**：推荐依据只使用已确认且可访问的证据。Figma 链接可访问、与当前范围一致且未过期时，推荐“以 Figma 作为视觉来源”；否则，若用户原始截图是当前唯一可信视觉证据，推荐“以用户提供截图作为视觉来源”；两者都不可用时，推荐“按 UI/UX 规则和相邻页面推导”。证据冲突或时效无法判断时不代选，说明冲突并保持 `needs-user-confirmation`。
  - **确认方式**：请按实际 `D-NNN` 确认一个结果标签；选择 Figma 时同时提供链接，选择截图时说明原图提供方式，选择其他时描述预期证据和行为。

  > **根据已确认的结果标签执行后续前端策略，并形成可延续的视觉契约：**
  > - **采用“以 Figma 作为视觉来源”**：【立即用工具执行】调用 Figma MCP 工具并触发 **本插件内** `fp-figma` 的前两步（拉取数据与骨架剥离），在这个设计阶段提前输出 `Visual Source`、`Figma 节点/页面`、`UI 组件树与 Figma 解析映射`、项目组件映射、Flex/Grid 容器规划、不可用项目组件的自封装理由、`Visual Checks`。这些详细小节只写入选定 frontend form 的一个详细内容所有者。**不得改用全局 `figma-to-vue`**。
  > - **采用“以用户提供截图作为视觉来源”**：以截图视觉事实为准，UI/UX 规范作为补充约束；如果截图来自用户提供的原始图片，优先读取原图事实，不用屏幕截图替代原图结论；在选定 frontend form 的一个详细内容所有者中写清截图来源、可确认/不可确认的视觉点、组件映射和 Visual Checks。
  > - **采用“按 UI/UX 规则和相邻页面推导”**：完全按照 `fp-frontend-spec` 的规范和相邻真实页面搭建；仍必须在选定 frontend form 的一个详细内容所有者中写 `Visual Source: UI/UX spec + existing code`、组件映射、布局规划和 Visual Checks，不得自行发明颜色、尺寸或交互行为。

- 页面/视图：新增哪些页面？菜单入口在哪里？
- 组件复用：复用现有组件还是新建？是否需要参考现有页面/组件文件骨架？
- 状态管理：沿用项目现有全局状态/数据获取方案，还是使用局部状态？
- 路由与权限守卫

**用户每次回答后**，先更新会话中的 Decision Ledger；不要立刻写文件。回答或推荐不会自动成为确认，`needs-user-confirmation blocks writing`。只有台账中所有 design-required 行终态、方案与设计章节完成审阅，并获得 separate write authorization 后，才写入设计文件。

### 第三步：提出方案与 trade-off

收集足够决策后（通常 3-5 轮），针对核心架构提出 **2-3 个方案**，说明各自 trade-off，并给出推荐理由。等待用户按相关 `D-NNN` 确认方案或给出替代选择后继续；整体“确认方案”不能替代仍未决行的逐项确认。

方案比较必须遵循 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/engineering-quality.md`：先说明满足当前验收的最简单可行方案，优先复用现有代码与框架能力。新增抽象、分层、组件、依赖、缓存、异步或配置，必须指出当前需求、已有实际变体或可验证性能约束的证据；“未来可能需要”不能单独作为依据，方案比较也不要求另造架构。

方案形态同时遵循 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/ub-mode.md` 的 Design 分支：先给出数据形状和能通过当前验收的最小方案，再给出从一开始就会采用的结构，并拆成可核验单元。两个方案因同一前提失败时，先用一句话写下该前提。该结构改变已确认 proposal 的行为、接口、架构或验收时，先记入 Decision Ledger 并等待确认。

有意延后复杂能力时，在既有架构决策或风险 owner 中说明简化内容与原因、适用上限、可验证的升级触发条件和升级方向；其他位置只链接。没有延后项时写“无”。简化不得削减当前验收、安全、权限隔离或数据一致性；不另建 debt 文件、表或状态机。新的取舍仍按对应 `D-NNN` 确认。

### 第四步：展示与分离技术设计 (前后端分离)

【立即用工具执行】进入逐节展示前（第二步、第三步架构决策已收敛后），先读取 `${CLAUDE_PLUGIN_ROOT}/skills/fp-brainstorm/design-template.md` 确定落盘章节骨架与高可读性表达载体（不要在第二步、第三步 Socratic 问答期间预加载，也不要在第五步写入门禁前加载共享文档风格契约）。逐节展示直接采用与落盘一致的章节结构和结构化载体（整体架构图、目录树、调用链、数据模型与 SQL、完整接口清单、状态流转表、前端菜单/路由/交互表），实现“所见即所落”。

因为完整的全栈系统设计文档极易过载，涉及多个端时应拆分；但必须按实际范围生成：
1. **涉及后端时才构建 backend design**：记录 DB 模型、API 契约、底层服务逻辑，并选择 `design/backend.md` 或 `design/backend/00-index.md`。
2. **涉及前端/UI 时才构建 frontend design**：记录路由表、状态管理方案，并选择 `design/frontend.md` 或 `design/frontend/00-index.md`；如果提供了 Figma，必须写清设计区域对应的项目组件映射和流式布局容器规划（取代绝对定位的 flex/grid 方案）。
3. **始终创建 `fp-docs/changes/<slug>/design/00-index.md`**：只列出实际存在的端，并直接链接该端选定的 canonical entry；不得让 change index 经由另一份摘要文件间接跳转。

#### Canonical design layout

新设计产物只允许写入 `fp-docs/changes/<slug>/design/`，不得创建或更新变更根目录下的旧 `design-backend.md` / `design-frontend.md`。

- 写入前选择 form。默认选择 small form。只有预计 small form 超过 500 行或 30,000 字符、用户明确批准 split form，或目标项目设置明确要求 split form 时才拆分；多个 feature、subsystem、page area 或 ownership domain 仅用于已选 split form 的分片边界，不单独触发拆分。不要先生成 monolith 再机械切割。
- 进入逐节展示前先预估目标端完整内容（含架构图、模型代码、多库 SQL、接口清单与审计元数据）的篇幅：若预计超过 **400 行**或 **24,000 字符**（存在逼近 500 行 / 30,000 字符硬上限而被迫删图压字的风险），应提前向用户说明篇幅风险并推荐 split form，经对应 `D-NNN` 明确批准后再选型；禁止先选 small form 而在落盘时有损压缩已确认内容。
- Small form：后端完整内容只写入 `design/backend.md`；前端完整内容只写入 `design/frontend.md`，且不得同时创建同名目录。
- Split form：后端只写 `design/backend/00-index.md` 和 manifest 列出的编号分片，不写 `design/backend.md`；前端只写 `design/frontend/00-index.md` 和 manifest 列出的编号分片，不写 `design/frontend.md`。
- 每个文件（包括 index 和 fragment）不得超过 **500 lines** 或 **30,000 characters**；任一硬限制将被越过时必须按语义边界继续拆分。这是 fallback limit，不是拆分目标。
- 每个 end-local `00-index.md` 使用 `| Order | File | Kind | Owns |` manifest，列出每个 sibling Markdown fragment 恰好一次；index 只负责导航和 ownership metadata，禁止让下游靠 glob、目录顺序或正文链接猜测顺序。
- 详细 contract、mapping、acceptance check 各有一个 owner；其他文件只链接，不复制正文。

#### Historical layout blocker

本 skill 是 Producer，不得产出旧根目录路径或 stable-file-plus-directory 组合。创建或续写前，只检查当前 slug、当前端的 exact paths：small file、split `00-index.md`、旧根目录 `design-backend.md` / `design-frontend.md` 和任何 historical dual structure；不得递归扫描历史 change/archive。

Historical checks inspect the current slug at exact paths only. Historical files and dual structures are structural conflicts in Producer and Consumer modes; there is no compatibility read. Migration requires explicit approval, validates all transferred content, and removes every obsolete path before work continues.

- 已有单一 canonical form 时保持该 form，除非已确认内容要求转换。
- historical file 或 dual structure 立即阻塞，不读取其正文、不猜测 ownership。
- 转换或迁移必须得到 explicit approval，把全部 unique content 转入一种 canonical form，验证后移除 obsolete path；不得在原 historical dual structure 上继续更新。

Frontend design 必须让以下三个视觉连续性小节各出现恰好一次，并共同归属于一个 detailed owner：small form 时归 `design/frontend.md`；split form 时归 manifest 中一个明确的 detail fragment。`design/frontend/00-index.md` 只记录该 fragment 的 ownership，不复制正文。后续 `fp-plan-frontend`、`fp-execute`、`fp-execute-sdd`、`fp-final-review` 都以该唯一 owner 为事实来源：

```markdown
#### Visual Source
- 类型：Figma / 截图原图 / UI-UX spec + existing page
- 来源：Figma URL + node/page 名称，或截图/customer issue system 图片路径，或相邻页面路径
- 可信边界：哪些视觉点已确认，哪些仍需后续 local viewer 验证

#### UI 组件树与 Figma 解析映射
| 设计区域/节点 | 目标 DOM/组件层级 | 项目组件 | 布局策略 | 关键 token/尺寸 | 备注 |
|---|---|---|---|---|---|

#### Visual Checks
- [ ] <检查点必须可执行，例如：工具栏高度、输入框/按钮对齐、表格空态、主次按钮颜色、页面 padding>
- [ ] <每项注明来源：Figma node / UI spec / UX spec / existing page>
```

若没有可确认视觉来源，不得生成空泛 `Visual Checks`；必须先向用户说明缺口并提问或标记设计阻塞。

如果 proposal 和代码探索都没有前端/UI 范围，不要生成任何 frontend design form、前端章节或空占位文件。

每个 actual-end 的 detailed owner 必须填写 `设计范围适用性`。架构主线、核心对象与职责、具体风险或无风险结论，以及验证方案是必填范围，始终拥有 canonical owner section 与证据。数据模型、状态/并发、接口/权限/兼容和前端是条件范围：适用时记录 owner 并写对应章节；不适用时 owner 为 `N/A`，由 inventory 行持有证据化理由并省略正文。每个 owner 只负责本范围事实，不得跨范围复制内容。

后端数据模型适用时，逐节确认须展示 `数据模型变更与 SQL`。结合当前模型和迁移证据，按物理表或存储列出表、字段、索引、约束和模型级逻辑或元数据的本次变更，写清每项的变更前后及依据。

- 有关系型表结构变更时，逐项展示对应的 `sql` 草案。注明已确认的目标数据库、方言和影响语法的版本或兼容模式。已确认支持多个库时必须覆盖全部目标库：DDL 语法完全一致的数据库合并展示 1 份共用 SQL，并在标题或兼容基线表中列明全部适用库及版本；存在方言或字段类型差异的数据库单独展示独立 SQL 块。SQL 供设计评审，不得执行或当作实库验证结果。
- 只有逻辑或元数据变化且物理表不变时，保留模型变更对照，并写明“无表结构变更”及依据。已证实无模型变更时，写明依据并省略对照表和 SQL。
- 无法判定是否有模型变更、缺少任一状态的依据，或影响 SQL 的方言信息未确定时，先展示有依据的部分，按既有 `D-NNN` 确认补齐后再确认并写入本节。
- 变更表和 SQL 与已有模型定义归属同一个后端详细正文 owner。Small form 写入 `design/backend.md`，split form 写入 manifest 登记的数据模型分片。

在现有架构主线、决策和风险章节交代上述复杂度依据与简化边界；验证方案覆盖这些边界。设计中的代码草图同步包含共享工程质量契约要求的 docstring 和必要注释，说明职责、非显然约束及取舍原因，供后续计划与实现沿用；不得用逐行翻译代码充数。

按已加载的 `design-template.md` 骨架逐节展开，**每节展示后等待用户确认**，并将相关 `D-NNN` 更新为有来源和确认凭据的终态。章节审阅不能替代未决决策的逐项确认；任何 `needs-user-confirmation` 必须先被解决。

#### 审阅期修订合入闭环

逐节展示与确认期间，用户在任一节提出的修改、补充或边界调整必须即时登记到会话内的**审阅期修订清单（Confirmed Revisions）**，避免在最终落盘时遗漏：

- 每条修订记录：`修订编号（如 R-01）`、`所属章节`、`关联 D-NNN`（若修订改变架构、数据、接口、权限或范围决策，先更新 Decision Ledger 并完成逐项确认）、`修订要点`与`受影响的前序已确认章节`。
- 每轮修订后即时在当前节回显修改后的关键片段供用户确认；若修订影响前序已确认章节（如更改字段名、并发序号规则、状态枚举或权限边界），同步标出跨节联动并一并合入，不得留下前后口径冲突。
- 请求写入前授权（`separate write authorization`）时，除选定 `form`、精确目标路径、`design/00-index.md` 入口和待移除旧路径外，必须一并展示本次将合入终稿的全部审阅期修订清单及对应章节（无审阅期修订时明确写 `none`）。

#### Pre-write content confirmation

这里的确认是**写入前内容确认**：用户先按 ID 确认所有 design-required Decision Ledger 行，再基于目标模板结构确认推荐方案、逐节设计内容与全部审阅期修订，并给出本次 form、exact paths 与 conversion/removal 的 separate write authorization；当前这一次 `fp-brainstorm` 调用才可继续完成共享风格契约加载与设计文件组装落盘（不再丢弃已确认章节重新起草）。它不是 `fp-start` 的写入后产物确认，也不授权进入计划阶段。

#### No second design finalizer

`fp-brainstorm` 是设计内容生成与设计文件写入的唯一所有者；Socratic 问答结束不是返回点。不得把已确认决策交给额外的设计收尾 Agent 或 Workflow，不得再执行全仓扫描、重新起草、契约统一、重写或多轮交叉验证。确需核验时，只对当前 slug 的 proposal、已确认设计内容和目标设计文件做一次有界一致性检查；发现阻塞则向用户说明，不得自行启动递归修订流程。

### 第五步：写入设计文件

写入设计文件前必须满足全部条件：

- 已提出 2-3 个方案和 trade-off。
- 每个 design-required decision ID 都是 `PRD-confirmed`、`code-verified`、`user-confirmed` 或 `not-applicable`，且有 Source 与 Evidence / explicit confirmation；不得把 agent recommendation、代码推断或泛化确认当作用户确认。
- 用户已按对应 `D-NNN` 明确确认推荐方案或给出替代方案；generic confirmation does not resolve 未决项。
- 设计章节已按实际涉及端与目标模板骨架逐节展示并确认；逐节审阅期间记录的全部审阅期修订（Confirmed Revisions）均已汇总展示并确认合入对应章节及受影响的前序章节（无修订时明确为 `none`）。
- 用户已明确确认可以写入列出的设计文件、选定的 small/split form，以及转换时要移除的 obsolete path；这是在逐项确认之后的 separate write authorization。
- `needs-user-confirmation blocks writing`：未满足任一条件时，不得创建、覆盖或移除设计产物。

#### Pre-write gate includes design index

The explicit pre-write gate covers the selected form, exact target paths, `design/00-index.md` direct entries, and any obsolete path approved for removal.

未满足这些条件时，不得创建、覆盖或移除 `design/00-index.md`、任一 end small file、split index、fragment 或 obsolete path。

【立即用工具执行】只有上述门禁全部满足后，才读取 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/document-style.md`（若因续办尚未加载则再读取 `${CLAUDE_PLUGIN_ROOT}/skills/fp-brainstorm/design-template.md`），**直接按已确认的逐节内容与审阅期修订清单组装落盘**，并补齐每个实际端 unique detailed owner 的终态 `### Decision Ledger`、`### Pre-write Confirmation Evidence`（含 `Confirmed review revisions merged` 记录）与 `### 设计范围适用性`。不得抛弃已确认章节从对话重新全文起草，不得删减已确认的架构图、目录树、调用链、接口清单表、状态流转表或关键示例。所有端共用 globally unique D-NNN sequence，跨端决策只能由一个 owner 持有，其他端只链接。每个 owner 的 `Covered IDs` 必须恰好覆盖自己的台账行。`design/00-index.md` 只记录 ownership，不复制决策正文，且不得持久化 `needs-user-confirmation`。

#### Post-write handoff

Post-write verification rejects dual forms, indirect change-index links, incomplete manifests, duplicate visual ownership, hard-limit violations, and residual obsolete paths.

在同一次写入后核验中，核对适用的后端模型变更与 SQL 均在详细正文且与用户确认一致，并逐条核对全部审阅期修订（Confirmed Revisions）已真实合入目标章节及受影响的前序章节、无旧说法残留，且架构图、目录树、调用链、接口清单等高可读性载体未被有损压缩。

写入后用工具做一次有界核验：`design/00-index.md` 直接链接每个实际端的选定 entry；每端恰有 small 或 split 一种 form；split manifest 中每个 listed fragment 存在且每个 sibling Markdown 被列出一次；所有文件满足 500 lines 与 30,000 characters；视觉三小节各有唯一 owner；转换时 obsolete path 已移除。然后报告实际写入路径与已合入审阅期修订条数，并输出：`✅ 设计文件已写入，返回 fp-start 进行产物核验与确认`。不得输出或暗示“进入计划阶段”，不得启动 `fp-plan`；只有外层 `fp-start` 获得写入后产物确认后才能推进阶段。

#### Resume boundary

恢复中断的 brainstorm 时，只解析当前 slug 的 proposal、其 Handoff Decision Ledger、`design/00-index.md`、每端 exact small/split path 和当前会话可证明的已确认决策。若已有 canonical form，先验证其结构、每个 actual-end detailed owner 的 Decision Ledger 和 Pre-write Confirmation Evidence，再继续该 form；缺少或存在未终态行时，必须回到对应 `D-NNN` 的逐项确认，不能把文件存在、历史摘要或 agent recommendation 当作门禁完成。若发现未获确认的 dual form、historical path 或 partial conversion，停止写入并请求用户确认迁移，不通过递归扫描或重写来“修复”。

---

## 设计文档格式

不要在第二步、第三步 Socratic 问答期间加载输出模板或共享文档风格契约。进入第四步逐节展示前先读取 `${CLAUDE_PLUGIN_ROOT}/skills/fp-brainstorm/design-template.md`，按落盘结构逐节确认；第五步写入门禁全部通过后，再完整读取 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/document-style.md` 做不改变结构与高可读性载体的润色并组装落盘；前端范围还必须保留上文定义的 Visual Source、组件映射和 Visual Checks 契约。

## 提问原则

- 每个问题必须遵循 `skills/_shared/decision-ledger.md#可理解的决策问题`：选项以采用后的真实业务或行为结果命名；用户表示不理解时，先用直白语言解释再重新提问，不得把该回答视为确认
- 每次只问一个问题，等待回答后再问下一个
- 提供 2-3 个选项，同时允许自由回答
- 不要一次性抛出所有问题
- 关注 proposal 的 In Scope 范围，不扩展到 Out of Scope
- 结合当前代码中的现有架构给出有依据的选项和推荐

## 完成标准

所有 In Scope 功能的关键架构决策已记录，且仅生成实际涉及端的设计文件。
