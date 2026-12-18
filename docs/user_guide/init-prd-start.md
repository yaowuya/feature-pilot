# FeaturePilot 用户指南：/fp-explore、/fp-init、/fp-prd、/fp-start

本指南说明 FeaturePilot 的低成本主线：可先用 `/fp-explore` 只读调查；再按需用 `/fp-init` 建立项目级信息层；只有确实要编写 PRD 时才显式调用 `/fp-prd`；最后可用 `/fp-start` 接住已确认 PRD，或直接从清晰功能描述进入提案、设计、计划、执行。

> 推荐路径：`/fp-explore <问题>`（可选） → `/fp-init`（一次，可选） → `/fp-prd <想法>` → `/fp-start <slug>`。

## 可选：先用 `/fp-explore` 调查

`/fp-explore <问题>` 用于只读调查当前代码、测试、接口、行为、约束、风险和可选方案。空输入只做有界项目概览，然后询问你想深入的方向。它不会创建 PRD/proposal/design/tasks，不会修改代码，也不会自动切换到其他流程。

`fp-prd`、`fp-start` 和 `fp-quick` 会在内部复用相同探索能力：PRD 只消费代码事实（用户可见现状、实现证据、待定产品决策分开返回）且仍由 `fp-prd-grill-me` 确认产品决策；start 仍由用户选择 quick/full；quick 仍须先确认内联计划才能实现。

## 1. `/fp-init`：初始化项目信息层

### 什么时候用

在目标项目第一次接入 FeaturePilot，或希望按需补齐项目级 settings / facts 时运行：

```text
/fp-init
```

### 它会创建什么

`/fp-init` 默认建立目标项目的信息层，也可按单独批准建立前端原型基座。v2 的 `manifest-only default` 默认只在项目根目录创建：

```text
fp-docs/
  manifest.md
```

它不预建空 `settings/`/`intel/`、Unknown/Decision、refresh policy 或 SDD handoff。可选目录随已批准文件按需出现。

`/fp-init` **不会**预创建这些目录：

- `fp-docs/changes/`：由 `/fp-prd`、`/fp-start` 等后续阶段按需创建。
- `fp-docs/archive/`：由 `/fp-archive` 归档时创建。
- `fp-docs/history/`：由 `/fp-archive` 记录历史时创建。

### 核心文件

| 文件 | 作用 | 什么时候读 |
|---|---|---|
| `fp-docs/manifest.md` | FeaturePilot 信息层唯一入口，记录 settings/intel 的索引、优先级、freshness 规则 | 每个 FeaturePilot 流程开始时先读 |
| `fp-docs/settings/agent.md` | 通用工作流与项目政策 adapter | 工作流/权限/验证策略相关时 |
| `fp-docs/settings/frontend.md` | 前端、UI、设计系统、视觉验收规则 | UI/页面/组件/前端实现相关时 |
| `fp-docs/settings/backend.md` | 后端、API、数据、安全、权限规则 | 后端/API/数据/安全相关时 |
| `fp-docs/settings/prototype-style.md` | 原型视觉与交互约束 | 生成或更新任一原型模式时 |
| `fp-docs/prototype-bases/<app-id>/manifest.json` | 同技术栈基座的源码、Mock、构建、静态预览及来源索引 | 仅该 app 的原型工作；实时验证来源 |
| `fp-docs/intel/project-facts.md` | 可选生成事实缓存，只含质量门禁与非显而易见的契约/架构/安全边界 | 仅相关时读取并回到当前源码复核 |
| `fp-docs/intel/.freshness.json` | metadata-only：source fingerprint、body hash、生成时间/版本 | `/fp-init` 实时计算 stale/conflict 时 |
| `fp-docs/intel/unknowns.md` / `decisions.md` | 可选 human-owned 项目知识 | 仅有实际内容、已批准且当前问题相关时 |

### 可选 CodeGraph 代码地图

`/fp-init` 在确定项目根目录后检测 CodeGraph。未检测到可用 CLI 时会让你选择：

1. **自动安装（推荐）**：说明 npm 全局安装影响后执行安装；该选择也授权为当前项目执行首次建图。
2. **展示安装步骤**：只显示前置条件、安装、可选 MCP 配置和建图命令，本轮不执行。
3. **跳过**：不安装、不配置、不建图，继续普通初始化。

唯一允许的自动安装命令是：

```text
npm install -g @colbymchenry/codegraph@latest
```

FeaturePilot 不使用 `irm`、`curl`、`install.ps1`、`install.sh` 或 `npx` 安装 CodeGraph。系统缺少 npm 时，它不会自动安装 Node.js，也不会切换安装方式；会说明前置条件并继续普通初始化。

CLI 可用后，`/fp-init` 会把 Agent MCP 配置与（必要时）首次建图合并为一次确认，一次批准覆盖并逐步汇报。MCP 配置会修改用户级配置，成功后通常需要重启相应 Agent；跳过 MCP 不影响 CLI 建图和查询。

项目根目录没有 `.codegraph/` 时：本轮自动安装已包含首次建图授权；如果 CLI 原本已安装，则会再次询问是否为当前项目建图。已有图和新图都必须通过 `codegraph status <project-root> --json` 验证，不能只凭目录存在判断可用。FeaturePilot 不会未经允许修改 `.gitignore` 或删除失败索引。

后续代码调查按 `MCP → CLI → 原有搜索` 使用代码图。每个 FeaturePilot 工作流最多执行一次健康检查和一次必要同步；失败会自动回退，不影响主流程。代码图只提供 `navigation-hint-only`，修改范围、精确契约和完成结论仍以当前源码、测试和命令输出为准。

#### 已有信息层如何刷新

项目已有 `fp-docs/manifest.md` 时，再次运行 `/fp-init` 会进入 `refresh-existing-information-layer`。它只读取 manifest、可选 `project-facts.md`、`.freshness.json` 以及 metadata 中列出的源路径，用当前 source fingerprint/body hash 实时计算 section 的 stale/conflict；这些 verdict 不写回 metadata 充当项目事实。

发现 stale 文件后会先展示文件级清单，再提供：

1. `refresh-stale-intel`：只重建清单中已批准且没有用户编辑冲突的 project-facts section，并更新 metadata。
2. 仅报告：不写入，后续继续实时检查当前源码。
3. 跳过：不做更多 freshness 检查。

`fp-docs/settings/*`、human-owned `intel/unknowns.md`/`decisions.md`、PRD/proposal/design/tasks、archive/history 不在批量刷新范围。旧 `unknowns-and-decisions.md`、`refresh-policy.md`、`sdd-handoff.md` 在一个发布周期内只能作为 manifest-listed 只读提示，不创建、刷新、要求或自动删除。

#### 代码写入后的索引更新

`fp-execute`、`fp-execute-sdd`、`fp-quick`、`fp-coverage` 或 `fp-module-review` 首次修改测试、fixture、配置或源码后，会把当前图标记为 `dirty-after-write`，本轮不再查询写入前的旧图。它们在写入后的用户可见返回前，对原本已存在的图执行一次 `post-write-sync`：

```text
codegraph sync <project-root> --quiet
```

同步后不重复运行 `status`，下一工作流仍会做正常健康检查，以捕获外部新增修改。同步失败只会记录原因并回退原有搜索，不阻塞测试、审查或完成；项目原本没有 `.codegraph/` 时不会在执行结束时隐式建图。

### 可选设置文件

`/fp-init` 会一次列出适用的可选 settings，逐文件确认后只创建被批准的文件；已确认无前端时省略 frontend/prototype-style。批准 discovery 后仍只创建 `project-facts.md` 和 `.freshness.json`，不保存 CodeGraph 拓扑，也不授权原型构建。项目级 unknowns/decisions 仍按需批准，缺失不是阻塞。

建议原则：

- 不确定就写 `Unknown`，不要猜测。
- 现有文件不覆盖，除非用户明确批准。
- 项目已有 `CLAUDE.md` / `AGENTS.md` / `GEMINI.md` / `CURSOR.md` 时，只在 manifest 中记录引用，不复制大段内容到 `settings/agent.md`。
- 公共 FeaturePilot 默认不强制客户技术栈、组件库、API envelope 或设计 token；客户规则保留在目标项目文档/settings 中。已验证 Django / Vue 时可直接复用通用内置规范，不引入特定客户依赖。

### Django / Vue 内置代码规范

`/fp-init` 根据当前应用的直接依赖及真实入口确认技术栈，按端自动选择规范：Django 后端选后端规范，Vue 前端选前端规范，双端选两份。不要求客户属于 CW 项目，也不需要再选择一套规范；非匹配端继续通用设置，证据不足记为 `Unknown`。

生成获批的 `settings/backend.md` / `settings/frontend.md` 时，`Code Standards` 登记内置 preset、插件相对资源、appRoot/版本证据、客户规范来源和明确覆盖。正文只维护在插件内，不复制进客户规则目录、不写本机安装路径。设计、规划、实现和 review 按需读取公共规范及当前端规范；独立执行/审查代理也须读取实际资源。

规范包含公共 Q01–Q05、Django B01–B09、Vue F01–F07，覆盖分层、输入/响应契约、ORM/事务/并发、权限审计、组件/状态/异步、样式、安全与验证。Vue 2.6/2.7/3、Pydantic v1/v2 按客户实际依赖适用，不强迫升级、安装库或采用私有基类/组件。

选中规范不等于写入批准：保持 `manifest-only default`；跳过 settings 就不登记。已有 settings、`.claude/rules` 等人工规范保留，修改须先看精确 diff 并明确批准。客户明确规范优先于内置默认，未决冲突如实说明；规范符合性与功能缺陷分别报告。

### 单独初始化或刷新原型基座

**项目已经 init 过，只想补建或刷新原型时，直接运行：**

```text
/fp-prototype-init
```

多前端项目可以指定已知 app-id 或项目内 app-root，例如：

```text
/fp-prototype-init apps/admin
```

该技能只处理原型基座，不重跑信息层、CodeGraph 安装/MCP、settings 或 discovery。主 manifest 不存在也可以运行，不会顺带创建它；已有主 manifest 只在精确 diff 获批后更新 Prototype Bases 小节，其余内容不变。

有前端时，默认建立 **`static-modular`** 静态基座：多文件静态资产（`css/tokens.css`、`css/layout.css`、`css/components.css` + classic script 的 JS），`delivery: no-build`，不装依赖、不跑构建器，入口可以直接双击用浏览器打开。设计 token 和组件视觉语义来自真实来源（既有 scss/token、`settings/prototype-style.md`、Figma 或截图），`componentMap` 逐行记录生产组件到静态类的映射。需要真实组件运行时、真实组件库行为或后续开发复用时，才显式选择 `project-native`。

- 无前端：跳过，不创建基座/空原型，不安装前端依赖；SSR/服务端模板不能简单判定为无前端。
- 多应用：先选择 app；每个 app 独立记录位置、模式和预览 cwd。
- 单独批准：先展示参考页面、模式选择及理由、文件、预览命令/cwd、依赖/配置/截图影响；可以初始化、仅报告或跳过。信息层仍可保持 manifest-only。
- 产物：`fp-docs/prototype-bases/<app-id>/manifest.json` 与静态资产；`static-modular` 无构建步骤。
- 原型仅保留本地、不提交 Git：原型操作前会按批准维护 `fp-docs/.gitignore`，排除整个基座、需求原型及归档原型（包括旧 prototype.html）。保留已有忽略规则，`.gitignore` 本身及 PRD/settings/真实 E2E 证据仍可提交。已跟踪原型需另经批准取消跟踪，保留本地文件；fresh 基座也要补齐该保护。
- 验证：`static-modular` 做结构自检、`file://` 直接打开、网络拦截与视觉对照；`project-native` 做独立构建、localhost 预览与网络隔离。未完成检查就如实报告，不以结构校验代替保真证明。
- 刷新：单独运行 `/fp-prototype-init`，针对选定基座检查相关源文件指纹和人工修改，批准后更新；fresh 基座默认复用，不重复构建，也不会覆盖已评审需求原型。

后续 `/fp-prd` 在本需求目录复制必要的基座静态资产快照，记录基座版本，再增量新增本需求的页面脚本、Mock 与入口（`static-modular` 保持守卫脚本在 `scriptOrder` 首位）。项目组件继续只读引用；共享基座和正式生产代码不随 PRD 被修改。缺失/过期基座需要先处理，不能自动降级模式。

### CW / 嘉为项目示例

FeaturePilot 可以携带明确标注的示例规范，例如本仓库的：

```text
examples/canway-cw/fp-docs/settings/
# Absolute path in this repository: D:/01-code/feature-pilot/examples/canway-cw/fp-docs/settings/
  agent.md
  backend.md
  frontend.md
  prototype-style.md
```

示例覆盖范围映射：

| 规范范围 | 示例文件 |
|---|---|
| 后端规范 | `backend.md` |
| 前端规范 | `frontend.md` |
| UI 规范 | `frontend.md` 的 UI/component/visual sections |
| UX 规范 | `frontend.md` 的 UX interaction sections |
| 原型视觉风格 | `prototype-style.md` |

当 `/fp-init` 通过只读启发式判断当前项目可能是 Canway / CW 项目时，它应主动询问是否采用这些示例规范作为 settings 初始草稿。采用行为必须满足：

- 只在用户确认后执行；不得自动写入。
- 只创建缺失文件；如目标项目已有同名 settings，必须再次询问是否跳过、查看差异或覆盖。
- 示例被复制到目标项目后就是可编辑的项目配置，不是公共插件全局默认规则。
- 检测不确定时不做特殊处理，继续普通 `/fp-init` 流程。

### 完成后你会得到什么

`/fp-init` 应报告：

- 工作区路径。
- `manifest.md` 创建/更新状态。
- `agent.md`、`frontend.md`、`backend.md`、`prototype-style.md` 创建/跳过状态。
- 是否保持 manifest-only，或生成 project facts/freshness metadata；是否经单独批准写入 human-owned knowledge。
- CodeGraph CLI、MCP、项目图和必要重启/回退状态。
- 检测到的外部项目文档。
- critical unknowns。
- 下一步建议：通常是 `/fp-prd <想法>` 或 `/fp-start <slug 或功能描述>`。

## 2. `/fp-prd`：把想法澄清为 PRD

### 什么时候用

普通产品想法、功能请求、用户故事、痛点或半成品需求本身不会自动触发 PRD 编写。

Use fp-prd only when the user explicitly invokes /fp-prd or $fp-prd, or explicitly asks to create, write, revise, or complete a PRD or product requirements document.

需要 PRD 时可运行：

```text
/fp-prd 我想给告警列表增加负责人筛选
```

### 输出位置

`/fp-prd` 只创建需求产物。PRD 根据已确认内容选择且只选择一种互斥形式：

```text
fp-docs/changes/<slug>/prd.md                    # 小型形式
fp-docs/changes/<slug>/prd/00-index.md           # 拆分形式的唯一入口
fp-docs/changes/<slug>/prototype/manifest.json   # project-native：源码、Mock、preview/index.html 与资产
fp-docs/changes/<slug>/prototype.html            # 旧或明确选择的 standalone-html
```

上面两个 PRD 路径是二选一，不允许并存；拆分形式还包含 `00-index.md` manifest 列出的编号分片。原型独立选择一种模式，`prototype.html` 与 `prototype/` 不得并存；原型目录不是 PRD 分片。

禁止把 PRD 写到 `fp-docs/prd-*.md` 或 `fp-docs/*.prd.md`。

### 关键门禁

`/fp-prd` 是访谈工作流，不是一句话生成器。写文件前必须完成确认：

1. 加载 `fp-prd-grill-me`。
2. 批量展示「建议采用的默认项（待批量确认）」Bucket A/B 项，给用户一次性审阅和纠错；Bucket A/B 只覆盖零影响措辞和低风险展示默认，高影响事项不进入批量确认。
3. Bucket C 待确认项必须一问一答逐个提问；助手不能自问自答，也不能把助手推荐说成用户决定。
4. 输出确认摘要：已确认决策、假设、非阻塞问题、是否生成原型、目标路径。
5. 等用户明确批准后，才创建 PRD/原型路径、修改隔离源码，并执行获批的构建/预览命令；原型摘要包含模式、app、基座版本、Mock 场景及文件/命令影响。

例外只有三类：

- 用户提供了完整 PRD，并明确批准标准化到模板。
- 用户明确说“无需提问，按以下假设生成”。
- 已有访谈答案和确认摘要获得用户批准。

### 只修改已有 PRD 的一部分

说明目标变更和要修订的内容，例如“修订 `alert-filter` 的 PRD，把负责人筛选改成多选，其他范围不变”。助手会先读原稿。拆分文档按索引顺序读全，再确认你要修订、替换还是取消。

修订时会沿用有依据、未受影响的决定，只追问本次变化带来的缺口。你仍会看到批量审阅和单独的写入确认。写入前可核对原文、拟改内容、受影响章节及路径。原稿有变化时会重新确认，修改后仍检查整份 PRD。

### 先业务、后页面

`/fp-prd` 不只整理页面改动。访谈按固定顺序推进：

1. 需求意图：用户是谁、痛点、预期业务结果、交付边界。
2. 部署和使用边界：单实例或多租户、隔离范围、各角色可做什么、数据是否跨范围共享。
3. 业务对象建模：核心名词里哪些是独立业务对象、哪些只是页面字段、哪些有生命周期、哪些会被引用。
4. 关系消歧：两个对象之间是归属、绑定、引用、筛选条件、数据来源、使用限制，还是无关系。关系类型确认前不讨论一对一或一对多，也不把 UI 顺序或现有字段当成业务关系。
5. 生命周期和引用语义：状态、可编辑范围、引用方绑定对象还是具体版本、新版本是否自动生效、旧版本停用后既有引用如何处理、历史结果是否冻结。
6. 内容模型：目标内容复用、拆分、合并还是新增，默认显隐、数据范围由谁配置、是否随版本冻结。
7. 主用户旅程和输出范围：深入设计哪个主体验，哪些输出只需一致性要求。
8. 异常、权限、日志和验收。
9. 原型选择：直接写 PRD、先做轻量产品线框，或先做可运行交互原型。

其中第 3、4、5 项在页面和原型问题之前完成。当前代码里的枚举、模块和字段不决定目标业务对象、内容模型或 MVP 边界。

- 例如提现改版，不能只写按钮和成功提示；还要明确申请如何流转、谁来处理、失败后业务处于什么状态，以及用户在哪里看到最终结果。
- “后台无需修改”也要说明现有能力和依据；没有证据时保留未知，不擅自判定要改或不改。
- 简单筛选、文案或纯展示调整可简述流程/状态不变及理由；新业务明确没有现状流程，不虚构后台或状态机。
- Bucket A 只包含用户已经表达的决定、本次验证过的现状，以及不改变范围或风险的措辞整理；Bucket B 只包含可轻易撤销、错误代价低、不影响数据边界/权限/生命周期/验收的展示默认。部署边界、对象关系、生命周期、版本语义、主交付体验范围和新增内容模块一律进入 Bucket C。
- Bucket C 通常以 3–5 个问题为目标，但高影响问题不因数量降级；超过时继续逐个确认或由用户明确缩小范围，已确认清楚的也不凑问题。
- 原型确认只覆盖已经展示的行为，未讨论的业务规则、后台影响和异常处置仍须在 PRD 写入前确认。

这些内容放在既有六章中，不增加顶级章节或额外业务分析文件。完成前会检查：拿掉页面描述是否仍能说明业务如何运行，测试是否验证业务结果而不只是点击反馈，以及不懂代码的产品经理能否只看 PRD 说清业务。

### PRD 的读者和语言

PRD 的默认读者是产品经理、业务方、设计师和研发评审者。正文只回答 Who / Why / What / Rule / Outcome，不描述 How。

除非你明确要求技术型 PRD，正文不会出现源码路径、文件名、行号、类名、函数名、模型名、接口名、字段设计、数据库/队列/事务实现、构建命令、端口、SHA、Git 状态或验证计数。代码探索结果会先转成用户可感知的当前行为再写进 PRD；实现细节留给 proposal、design 和 tasks。

原型小节只记录四项：原型入口、演示范围、从原型确认的产品结论、原型未覆盖的业务范围。原型模式、源码与 Mock、基座与哈希、构建/预览命令和端口、验证记录都保存在 `prototype/manifest.json` 和原型 evidence 中。

完成汇报默认只给产品读者关心的内容：PRD 入口、核心范围、原型入口（若有）、仍未解决的问题和下一步命令；构建日志、哈希、端口和 Git 状态只在你要时才展开。

### PRD-first 与 Prototype-first

| 模式 | 触发条件 | 产物顺序 |
|---|---|---|
| PRD-first（默认） | 普通需求；包括页面较多的需求 | 确认 PRD 决策后写 PRD；原型按第 9 项的选择决定 |
| Prototype-first | 只有你明确要求先看原型、先看页面或先做交互稿 | 确认原型决策，生成并评审原型，再补齐业务决策、确认并写 PRD |

页面或交互较多的需求只会**推荐**原型，不会自动进入完整原型工程。未获得你的选择前，不会创建原型源码、安装依赖或运行构建/预览。原型也分用途：产品评审原型只确认信息结构、页面流程、可见状态和文案，不要求独立构建工程、网络隔离证明或 manifest 哈希；技术可运行原型才提供高保真交互、真实组件映射、Mock 网络隔离和构建/视觉验证。

顺序模式不决定渲染技术。已有前端默认 `static-modular`（无构建、`file://` 可双击打开、组件映射可核对）；需要真实组件运行时时选 `project-native`（真实组件 + 构建 + 独立预览）；明确的单文件轻量场景用 `standalone-html`。原型设置存在时按需读取，但缺少 prototype-style 不代表可以用中性样式替换已有真实组件。模式是用户选择，构建器缺失或构建失败都不构成自动切换模式的理由。

### PRD 模板要求

逻辑 PRD 必须使用 `fp-prd` skill 的 Mandatory PRD Structure；无论小型文件还是 manifest 顺序拼接后的拆分分片，都要保留固定章节：

1. 用户故事
2. 核心业务流程
3. 功能需求
4. 非功能需求
5. 测试建议
6. 待确认问题

不能重命名、合并、删除、重排这些顶级章节；表格列名和功能小节也必须保持模板约定。

### 上下文读取规则

`/fp-prd` 应保持 lazy context：

- 先读 `fp-docs/manifest.md`（如果存在），只作为索引。
- UI/原型相关才读 `settings/frontend.md` / `settings/prototype-style.md`。
- 后端/API/权限/数据会影响产品决策时才读 `settings/backend.md`。
- 不批量读取 `fp-docs/intel/*`、历史 changes、archive、history。
- 当前实现事实以当前代码和命令输出为准；generated intel 只是可能过期的导航线索。

### 下一步

完成后通常运行：

```text
/fp-start <slug>
```

其中 `<slug>` 对应 `fp-docs/changes/<slug>/prd.md` 或 `fp-docs/changes/<slug>/prd/00-index.md`，但不能同时对应两者。

## 3. `/fp-start`：接住 PRD 进入开发链路

### 什么时候用

当 PRD 已经确认，或你已经有清晰的功能描述并希望进入开发流程时运行：

```text
/fp-start <slug>
/fp-start 给告警列表增加负责人筛选并支持保存筛选条件
```

### 缺少 `/fp-init` 时怎么办

`/fp-start` 启动时只检查项目根目录下的 `fp-docs/manifest.md`。

如果缺失，它应提示：

```text
未检测到项目根目录下的 fp-docs/manifest.md。建议先运行 /fp-init 初始化 FeaturePilot 信息层，以便记录 settings/intel；这不是强制要求。
```

然后继续遵守这些规则：

- 不因此停止。
- 不自动运行 `/fp-init`。
- 不从 `/fp-start` 创建 `manifest.md`、`settings/` 或 `intel/`。
- 如果用户继续，只能按需创建本次变更产物，例如 proposal 的小型 `fp-docs/changes/<slug>/proposal.md` 或拆分 `fp-docs/changes/<slug>/proposal/00-index.md` form。

### PRD handoff

如果参数 `<slug>` 能唯一解析到下列一种 canonical PRD form：

```text
fp-docs/changes/<slug>/prd.md
fp-docs/changes/<slug>/prd/00-index.md
```

`/fp-start` 必须读取小型文件，或严格按 split manifest 顺序读取全部 PRD 分片，并把解析后的逻辑 PRD 作为需求来源交给后续 `fp-propose`，避免重复访谈已确认的 PRD 决策。

如果参数是功能描述，且存在唯一明显相关的近期 PRD，应询问用户是否使用该 PRD，或从当前描述重新开始。

### 产物布局契约

PRD、proposal、单端 design 与单端 plan 都采用 compact-first、mutually exclusive 的小型/拆分二选一规则：

| 逻辑产物 | 小型形式 | 拆分形式 |
|---|---|---|
| PRD | `prd.md` | `prd/00-index.md` 加 manifest 中列出的分片 |
| Proposal | `proposal.md` | `proposal/00-index.md` 加 manifest 中列出的分片 |
| Backend design | `design/backend.md` | `design/backend/00-index.md` 加 manifest 中列出的分片 |
| Frontend design | `design/frontend.md` | `design/frontend/00-index.md` 加 manifest 中列出的分片 |
| Backend plan | `tasks/plan-backend.md` | `tasks/backend/00-index.md` 加 manifest 中列出的分片 |
| Frontend plan | `tasks/plan-frontend.md` | `tasks/frontend/00-index.md` 加 manifest 中列出的分片 |

产物形式采用紧凑优先（compact-first）且 small/split 互斥：预计完整逻辑产物不超过 500 行和 30,000 字符时默认使用 small form；只有预计超过任一硬限制、用户明确批准 split form，或目标项目设置明确要求 split form 时才拆分。功能、子系统、页面区域、任务组或 ownership domain 只用于拆分后的语义边界，不单独触发拆分。

FeaturePilot 过程文档的叙述性内容默认使用中文；代码、命令、路径、技术标识符、API 字段和契约要求精确匹配的 schema 关键词保留必要英文。当前用户明确语言指令优先于目标项目设置。

每个 Markdown 文件（包括 `00-index.md` 和分片）继续执行 500 行和 30,000 字符双重硬上限；超过任一硬限制就继续按语义拆分。

`design/00-index.md` 只列实际存在的端及其 canonical entrypoint。`tasks/00-overview.md` 是 two-end-only overview：只在 backend 和 frontend 两端计划都存在时生成；任何单端计划都不能生成 overview。双端 overview 只保存两端 canonical entrypoint、跨端依赖/执行阶段和从唯一 owner checkbox 派生的进度，不复制 task body 或 checkbox。

Consumer 先检测 canonical small file 与 split directory 的 `00-index.md`，再按 manifest 顺序读取，不能从 recursive glob、文件系统顺序或正文链接猜测分片。There is no read-only compatibility：根级 `design-backend.md` / `design-frontend.md`、任何 design/task stable-file-plus-directory pair、`prd.md` 与 `prd/` 并存、`proposal.md` 与 `proposal/` 并存，在 Producer 和 Consumer 中都直接阻塞。继续前必须明确批准迁移、合并或转移必要内容到唯一 canonical form，并删除 obsolete paths。

### 完整开发链路

`/fp-start` 执行阶段：

1. `fp-propose`：生成并确认 proposal 的小型 `proposal.md` 或拆分 `proposal/00-index.md` form。
2. `fp-brainstorm`：生成并确认技术设计；`design/00-index.md` 映射实际存在的端，每端直接选择 `design/<end>.md` 或 `design/<end>/00-index.md`。
3. `fp-plan`：生成并确认细粒度执行计划；每端直接选择 `tasks/plan-<end>.md` 或 `tasks/<end>/00-index.md`。只有双端计划才生成无 checkbox 的 `tasks/00-overview.md`；每个可执行任务的 checkbox 只存在于一个 owner file。
4. `fp-execute`：默认在当前上下文按 TDD 直接执行已确认任务，每个任务完成一次 inline 自审。
5. `fp-final-review`：最终整分支审查。
6. 建议 `/fp-archive`：归档完成的变更。

阶段 1、2、3 完成后都必须停下等待用户确认；没有确认不得进入下一阶段。

### 小需求分流

`/fp-start` 在阶段 1 前会做轻量判断。如果需求明显是局部页面/组件调整、小接口/字段/文案变更、明确范围 bugfix，且不需要完整 FeaturePilot 留痕，它应询问是否改走 `fp-quick`。

用户确认后才切换。选择 `fp-quick` 后，助手复用本次范围内仍然有效的源码和测试证据，只补查有变化、缺失或无法核实的部分。切换流程后仍需单独确认内联计划，批准前不会改代码。

只调整现有文案、样式或简单配置时，计划默认用两行说明改动和验证。完成后用三行概括结果、验证和自审。失败、未验证项与实际风险会另行说明。局部缺陷会补充复现和回归测试，小功能会展开改动范围、步骤和风险。

### 上下文读取规则

- `fp-docs/manifest.md` 存在时先读。
- 只读取当前阶段需要的 settings/intel，不批量读取整个 `fp-docs/`。
- 不读取历史 `changes/`、`archive/`、`history/` 作为实现背景。
- 当前代码、测试、路由、模型、组件和 API 是实现事实来源。
- 已批准的 PRD、proposal、design、tasks 是本次目标状态来源。

## 4. 推荐工作方式

### 新项目或首次接入

```text
/fp-init
/fp-prd <一句话想法>
/fp-start <prd-slug>
```

### 已有 PRD

```text
/fp-start <slug>
```

### 没有时间初始化

```text
/fp-prd <想法>
/fp-start <slug>
```

FeaturePilot 会提示建议 `/fp-init`，但不会强制停止。后续如需要长期复用项目规范，再补跑 `/fp-init`。

### 想先看原型

```text
/fp-prd 先给我出一个 <页面/交互> 原型
# 原型确认后
/fp-start <slug>
```

也可以先正常写 PRD，在访谈第 9 项的原型选择里选「先做轻量产品线框」或「先做可运行交互原型」。页面较多本身不会触发原型工程。

### 覆盖率专项

当目标是先冻结统计口径，再按可恢复 owner batch 补充测试，并以 fresh full-suite 与 exact coverage 双门验收时，使用独立的 [`fp-coverage` 指南](fp-coverage.md)：

```text
/fp-coverage 将 <metric> coverage 提高到 <明确目标>
```

它不会由 `fp-start` 自动触发；普通 feature 只缺少少量明确测试时，继续使用正常执行流程。

### 模块专项审查

当目标不是一个待归档 FeaturePilot change，而是一个大型功能模块或多个相关模块时，独立运行：

```text
/fp-module-review <模块目录、符号或功能边界>
```

`fp-module-review` 在 `fp-docs/module-reviews/<slug>/` 建立可恢复工作区，先冻结范围和兼容/测试基线，再按 ownership/call flow 分波审查。Finding 使用稳定 `MR-FNNN` owner；外部行为或安全策略变化必须按 ID 逐项批准，批准前不得修改生产行为。完整模式、产物、恢复与完成状态见 [`fp-module-review` 指南](fp-module-review.md)。它不会由 `fp-start` 自动触发，也不替代变更归档前的 `fp-final-review`。

### 执行模式

计划确认后的默认执行入口是 `fp-execute`，它只维护简单 progress ledger，在当前上下文连续完成任务，随后运行一次独立 `fp-final-review`。

只有用户明确要求 `fp-execute-sdd`、SDD 或 fresh implementer/reviewer 隔离时，才使用复杂执行模式，以获得任务 brief、逐任务独立审查、修复循环和 SDD final review；不要仅根据任务规模或风险自动切换。

### UI/E2E delivery gate

每个 UI-bearing task 声明 `static-only`、`interactive` 或 `business-flow`。Visual Evidence Manifest 与 UI/E2E Delivery Contract 是两份独立记录，只按 `Task ID + Case ID` 关联；不要重复视觉证据。`static-only` 只有在视觉通过后并记录 evidence-backed reason 时，才可将 E2E 记为 `N/A`。

`interactive` 和 `business-flow` 必须运行 real browser E2E，并遵守 zero-mock rule；覆盖范围来自需求与源码分支/边界，不限于主流程。优先复用 existing project runner、已安装 browser extension 或本机已有 `playwright-cli`。三者均不可用时，FeaturePilot 进入 `BROWSER_CAPABILITY_GATE`，向客户展示影响和精确可选安装命令，并由客户选择 extension、全局 local CLI 或暂不安装；不得静默安装（never silently install）或修改目标项目依赖、lockfile、配置、CI 或浏览器组件。`business-flow` 还要证明 real core API、real persistence or permission result 与 cleanup。Core UI/E2E blocker cannot be waived or overridden before archive。
