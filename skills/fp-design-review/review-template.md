# Technical Design Review Output Contract

Read this file only after `fp-design-review` resolves canonical design artifacts, verifies every merged Decision Ledger row is terminal, and passes design sufficiency. The skill must already have loaded `${CLAUDE_PLUGIN_ROOT}/skills/_shared/document-style.md`.

Write only `fp-docs/changes/<slug>/review.md`. It is the change-root unique review entry, always small form, and covers every actual end. Narrative defaults to Chinese; exact code, commands, paths, identifiers, and API fields retain necessary English.

Generate applicable sections only. Omit an inapplicable data/state/interface/frontend section instead of writing empty boilerplate. Never omit the opening conclusion, business/technical mainline, core-object responsibilities, risks and validation, review order, conclusion record, or design entry.

决策统计、整体架构、数据模型、完整接口契约、核心状态流转、评审关注点、建议评审顺序和建议抽查路径必须融入下列完整评审结构；直接投影人工审阅友好的核心设计内容，不得复制决策正文，不得编造设计事实。

````markdown
# <功能描述> — 开发设计评审

## 评审结论

<首段直接给出建议结论：通过、有条件通过或退回修改；说明最主要依据和仍需关注的风险。>

| 评审面 | 结论 | 设计依据 |
| --- | --- | --- |
| 决策 | <共 N 项；阻塞 N / 非阻塞 N；全部终态> | <唯一 design 锚点> |
| 数据 | <关键变化或无> | <唯一 design 锚点或“无”> |
| 接口 | <关键变化或无> | <唯一 design 锚点或“无”> |
| 前端 | <关键变化或无> | <唯一 design 锚点或“无”> |
| 不做事项 | <明确边界> | <唯一 design 锚点> |

## 业务和技术主线

<按触发、处理、状态变化、结果与失败收束说明完整主线；在主线中提炼最简单可行方案、复用点和新增复杂度的当前必要性，链接相应 design owner；只提炼设计已有内容。>

### 整体架构与调用链

```text
<直接精确投影 canonical design 中的整体架构图（ASCII 或 Mermaid）；设计无图示时按已确认架构边界用紧凑 ASCII 图呈现，不得编造未确认组件。>
```

| 触发场景 | 核心调用链 | 可观察终态 | 设计依据 |
| --- | --- | --- | --- |
| <场景/入口> | <端到端调用路径> | <持久化/返回/失败收束> | <design 锚点> |

## 核心对象与职责

| 对象/模块 | 职责 | 不负责 | 协作对象 | 设计依据 |
| --- | --- | --- | --- | --- |
| <对象> | <单一职责> | <边界> | <依赖或调用方> | <design 锚点> |

## 数据模型评审

数据模型适用时，只生成一种字段定义表示：canonical design 含接近实现的模型代码时精确摘录代码并省略“完整字段定义”；否则使用已确认的完整字段定义表并省略代码小节。不得从字段表推导或编造模型代码。

### 数据模型变更前后对照

后端数据模型适用时，按已确认设计提炼本次变更，列出每项的前后状态和正文锚点。新增项的变更前写“不存在”，删除项的变更后写“已移除”。

| 物理表/存储 | 变更对象 | 操作 | 变更前 | 变更后 | 设计依据 |
| --- | --- | --- | --- | --- | --- |
| <实际表名或存储位置> | <表、字段、索引、约束、模型逻辑或元数据> | <新增/修改/删除> | <已确认的当前状态> | <已确认的目标状态> | <实际数据模型正文锚点> |

逻辑或元数据变化未改变物理表时，保留模型对照并标明“无表结构变更”。已确认无模型变更时，说明依据并省略表格。不展示 SQL 草案，相关 SQL 由后端详细设计正文持有。

### 接近实现的模型代码

```text
<仅当 canonical design 含已确认模型代码时精确摘录；不得自行补充字段。>
```

### 完整字段定义

| 字段 | 类型 | 必填/空值 | 默认值 | 关联/约束 | 设计依据 |
| --- | --- | --- | --- | --- | --- |
| <仅在无模型代码时摘录完整字段定义> | <类型> | <规则> | <默认值> | <关联或约束> | <design 锚点> |

### 物理存储、继承与关键取舍

| 逻辑对象 | 物理表/存储 | 继承来源与主键/关联 | 关键字段或存储取舍 | 重复存储结论 |
| --- | --- | --- | --- | --- |
| <对象> | <表或存储> | <基类/mixin、主键或引用键> | <文本/JSON/压缩等方案与读写取舍> | <结论> |

### 查询模式与索引映射、约束与迁移

| 查询模式 | 过滤/排序/关联字段 | 索引或访问路径 | 设计依据 |
| --- | --- | --- | --- |
| <查询> | <字段顺序> | <索引/访问路径> | <design 锚点> |

<补充唯一约束、软删除语义、migration 和回滚影响；不得重新设计。>

## 接口、权限和兼容边界

### 接口清单与契约

<直接投影 canonical design 中已确认的 HTTP/RPC 接口清单与跨端/宿主公共接口方法，避免用抽象分组替代具体契约。>

| 接口/方法 | 入口/路径或签名 | 核心输入与输出 | 权限与隔离边界 | 设计依据 |
| --- | --- | --- | --- | --- |
| <接口名称或公共方法> | <Method Path 或方法签名> | <必填参数、返回摘要与关键限制> | <角色/权限点/新旧边界> | <design 锚点> |

<如有关键并发控制或幂等字段（如乐观锁序号）跨接口流转规则，或响应封装与错误码边界，在此以紧凑矩阵或短段补充。>

## 状态、并发和执行流程

<仅在适用时生成；用状态流转表说明允许原状态、成功/失败终态与并发字段变化，并补充关键执行顺序、失败恢复与外部调用保护边界。>

| 触发事件/操作 | 允许原状态 | 成功终态与并发变更 | 失败/异常收束 | 设计依据 |
| --- | --- | --- | --- | --- |
| <操作> | <原状态> | <目标状态与并发校验变化> | <回滚/保留原状态/拦截原因> | <design 锚点> |

## 前端方案

<仅在适用时生成；直接投影菜单/路由结构、核心页面状态与交互规则、关键组件复用边界和可执行 Visual Checks 重点，避免写成跳转提纲。>

| 页面/视图 | 路由与入口 | 核心交互与状态边界 | 复用组件与视觉依据 | 设计依据 |
| --- | --- | --- | --- | --- |
| <页面/弹窗> | <路径/菜单位置> | <搜索/表单/校验/权限/异常行为> | <复用组件、Visual Source 与关键 Visual Checks> | <design 锚点> |

## 主要风险、迁移、发布和验证

### 主要风险

| 具体失败场景 | 影响 | 预防或处理 | 设计依据 |
| --- | --- | --- | --- |
| <触发条件和错误结果> | <用户/数据/系统影响> | <已确认处理> | <design 锚点> |

<提炼设计已有的简化取舍：延后内容与原因、适用上限、可验证升级触发条件和升级方向，并链接唯一 owner；无延后项时写“无”。检查是否保留当前验收、安全、权限隔离和数据一致性，不新增 debt 表或另行设计。>

### 迁移与发布

<说明 schema/data migration、兼容窗口、发布顺序、回滚和监控；无适用项时说明设计为何无此风险。>

### 验证清单

- [ ] <可执行命令、测试或人工检查；写出预期结果和 design 锚点。>

<验证清单同时覆盖已确认简化边界及实现时的注释自审，沿用上述复选框格式。>

## 评审顺序与抽查路径

1. <最高风险章节及原因；附 design 锚点。>
2. <下一章节及原因；附 design 锚点。>

- 建议抽查：`<path:line>`

## 评审结论记录

- [ ] 通过：设计完整，可以进入计划阶段。
- [ ] 有条件通过：<必须在计划或实现前满足的条件。>
- [ ] 退回修改：<需要返回 fp-brainstorm 的精确章节。>

## 设计入口

- `design/00-index.md`
````

`review.md` is a review document, not a decision record or second design owner. Decision Ledger is summarized by count only;不得复制 Decision Ledger rows，不得机械复制叙述性设计正文。面向人工评审的高可读性核心内容（整体架构图与调用链、模型代码或完整字段定义表之一、完整接口清单与公共接口签名、状态流转表、前端菜单/路由与核心交互表）应从已确认设计精确投影，不得自行补充字段、编造组件或退化成空泛跳转提纲；SQL 草案仍由后端详细设计持有，`review.md` 不展示 SQL 代码块。

The complete file must remain within 500 lines and 30,000 characters. If deduplication and links cannot keep it within both limits, block instead of truncating because `review.md` has no split form. 当大型双端设计逼近上限时，优先完整保留整体架构图与调用链、数据模型、完整接口清单、状态流转与风险验证；优先精简抽查行号、重复背景叙述与低价值元指引。

复选框只用于验证清单和最终评审结论。正文、表格、图示、模型代码和解释各自承担不同职责，不重复同一事实。设计入口只出现一次。

## Document readability self-review

- 第一段直接给出结果，主线、整体架构、数据模型和接口契约直接可评审，不依赖反复跳转设计原文。
- 标题最多三级；段落不超过 7 行，并优先控制在 4 行以内。
- 必要术语首次出现时使用直白解释；精确技术标识符保持不变。
- 风险写出具体失败场景、影响和已确认处理，不使用“注意风险”等空泛措辞。
- 复选框只用于验证清单和最终评审结论。
- Decision Ledger 只统计，设计事实只精确投影或提炼，不新增或改变结论。
- 复杂度依据、延后项和代码草图注释只从 canonical design 提炼或精确摘录；依据不足时返回 `fp-brainstorm` 定点修订，不扫描源码或编造方案。
- 字段定义只由模型代码或完整字段定义表之一承载；物理存储/取舍表和查询/索引表不重复字段事实。
- 数据表格、图示、代码和解释不重复表达同一事实。
- `## 设计入口` 恰好出现一次。
