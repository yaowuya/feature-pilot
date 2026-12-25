# FeaturePilot Prototype Contract

在识别前端/初始化基座，或创建、读取、修改、验证、归档任一原型时读取本文件。它是原型模式、来源、构建、数据隔离和产物所有权的唯一契约；普通无 UI 的需求无需加载。`${CLAUDE_PLUGIN_ROOT}` 的锚定规则由 workspace-rules 拥有。

## Capability and rendering mode

原型基座是**可独立运行、数据 mock-only** 的前端资产。已有前端默认把它做成 `static-modular` 静态基座；需要真实组件运行时或后续开发复用时才做 `project-native` 同技术栈源码工程。Vue 项目复用 Vue 设计语义，React 项目复用 React 设计语义；真实组件库的 token、密度、状态与交互语义保留，不以纯 HTML 放弃真实视觉来源。

有界检测：读取已有 manifest/settings 指针、候选 package/lockfile、构建配置以及实际页面/路由/模板入口；只查看少量相关源码。依赖中出现框架名不是充分证据；排除 node_modules、dist、示例与不属于目标应用的代码。复用已得到的事实，不再做全仓扫描。

| 能力 | 行为 |
|---|---|
| `no-frontend` | 已确认没有 Web 页面或模板：init 不提供 frontend/prototype-style 生成选项，不创建基座/空原型、不安装前端工具；保留已有人工文件 |
| Web frontend | 记录 appId、appRoot、实际框架/版本、构建器、组件/样式/资源入口；默认推荐 `static-modular` 基座 |
| 多应用 | 按实际入口区分 app；选择目标，不合并依赖/主题/命令 cwd，不默认处理全部应用 |
| SSR / 服务端模板 | 属于有 UI，检查构建期与请求时依赖；不能仅凭框架名宣称可静态导出 |
| `unknown` / 非 Web 客户端 | 说明证据不足或能力边界，不等同于 no-frontend，不强装 Web 栈 |

渲染模式与 PRD-first/Prototype-first 顺序模式正交：

- **`static-modular`（已有前端默认推荐）**：多文件静态资产——`css/tokens.css`、`css/layout.css`、`css/components.css` 加 classic script 的 JS 与可直接双击打开的入口 HTML；`delivery: no-build`，不装依赖、不跑构建器，`file://` 下即可评审。用 `componentMap` 记录生产组件到静态类的映射，`scriptOrder` 固定 classic script 加载顺序，`network-guard.js` 在无构建环境下同样 enforce `deny-business-network`。
- **`project-native`（需要真实组件运行时才选）**：真实组件 + 隔离源码入口 + 场景 Mock + 独立构建/预览。已有合适 Storybook/stories 优先复用其实际版本和上下文；不强制安装 Storybook、不迁移构建器。
- **`standalone-html`**：已有 `prototype.html` 保持可读、可按批准修改；仅在用户明确选择单文件轻量草图/降级时新建。无基座。
- 无 UI 的需求默认不生成原型。以后明确新增前端时重新判断需求，不因初始化时 no-frontend 永久禁止原型；绿地框架及输出模式须先确认。

模式由需求和用户选择决定，不是失败后的自动降级：构建器不可用、构建失败或依赖缺失都不构成从 `project-native` 切到 `static-modular` 的许可；反过来，选择了 `static-modular` 也不得因为"静态更快"而跳过 `componentMap` 与视觉来源核对。两种模式都不得以 CDN 或真实业务后端替代本地资产与 Mock。

### 两种原型用途

原型只由用户显式选择触发，UI-heavy 本身不是触发条件。按用途区分：

- **产品评审原型**：确认信息结构、页面流程、可见状态、操作结果和产品文案。默认不要求完整网络隔离证明、技术复用证据或 Git 索引检查；最轻形式可以是已批准的轻量产品线框。
- **技术可运行原型**：高保真交互、后续开发复用、真实组件映射、Mock 网络隔离、视觉验证。只有用户明确选择时才进入，并完整遵守本契约的全部隔离与验证门禁。

产品评审原型只放宽上述技术门禁，不放宽 local-only Git 保护、Mock-only 数据、禁止访问真实业务服务、禁止覆盖生产入口和写入前审批。两种用途都必须登记 manifest 与 evidence（`static-modular` 同样是结构化产物，不是散落文件）。原型确认都只覆盖已演示内容；未演示的权限、版本、异常和后台规则仍须产品确认，原型技术完成不代表 PRD 可以跳过产品语言门禁。

### 元数据归属

同一信息只有一个详细 owner：PRD 只写原型入口、演示范围、已确认结论和未覆盖范围；`prototype/manifest.json` 拥有源码、Mock、基座、命令和资源；原型 evidence 拥有结构、直接打开、网络、视觉和交互验证记录；design 拥有实现方案；tasks 拥有执行步骤。原型技术元数据不得复制进 PRD 正文。

## Canonical artifacts and ownership

- 基座：`fp-docs/prototype-bases/<app-id>/manifest.json`，由 **fp-prototype-init** 按批准管理；fp-init 的可选阶段委托该技能，不维护第二套创建/刷新流程。`app-id` 为 kebab-case。
- Native change：`fp-docs/changes/<slug>/prototype/manifest.json`，由 **fp-prd** 按当前 change 的批准管理；同目录存源码、Mock、构建配置、`preview/index.html` 和本地 assets。
- Legacy change：`fp-docs/changes/<slug>/prototype.html`，仅 standalone-html。
- **`prototype-conflict`**：同一 change 同时存在 `prototype.html` 和 `prototype/` 就停止；`prototype/` 无 manifest 也是不完整产物，不能忽略后另写 HTML。目录不是 Markdown split form，不能当作 PRD fragment 遍历。
- 每个 feature 的 `3.N.4 原型` 只指向解析出的权威原型入口，并记录演示范围、已确认结论和未覆盖范围；技术元数据由 manifest/evidence 独占。PRD small/split、六章及四小节不变；其它文件链接而不复制细节。
- 修改/覆盖/转换必须先展示写入与移除范围，转移独有内容，验证新产物后才按批准删除旧形式。禁止破坏性复制、覆盖生产入口或修改共享基座来实现某个 change。

默认原型源码/配置位于所属基座或 change 原型目录。可以只读引用当前前端组件和样式，使用原包管理器/构建器；不复制整个仓库或 node_modules。不在生产目录新增文件来绕过路径限制：确有此需要时先报告明确额外范围，未批准就停止该基座构建，普通 PRD 可继续。

## Local-only Git protection

**prototype-gitignore-guard**：原型是 local-only 工作文件，基座、需求原型及归档原型的源码、Mock、manifest、预览、资源和原型专属证据均不得提交。只有原型操作触发此门禁；无前端或不生成原型时，不改变 manifest-only 初始化默认产物。

在创建、修改、复用或归档原型前：

1. 读取 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/prototype.gitignore`，并检查项目根下 `fp-docs/.gitignore` 的现有内容及相关 tracked prototypes。将所需 .gitignore diff 和索引处置纳入当前操作的明确批准范围；fresh-reuse 也必须补齐此保护，但不因此重建源码。
2. 获批后，在任何原型写入前创建或维护 `fp-docs/.gitignore` 的 `FeaturePilot local prototypes` managed block。文件不存在时使用模板；无 block 时用换行隔开原有末行后追加；恰有一个完整 block 时仅替换该块，保留块外规则。重复/不完整标记先报告冲突，不覆盖整文件，不修改根 .gitignore 或用户的其它规则。
3. `.gitignore` 本身应纳入版本控制；PRD、proposal、design、tasks、settings、intel 与真实 `.fp-execute` 证据不属于排除范围。legacy HTML 保持自包含，不把原型专属 sidecar 资源散落到排除目录外。
4. 在 Git 仓库内，以项目根为 cwd，对相关实际/计划路径运行 `git check-ignore --no-index`，逐路径校验或逐项核对命中清单，不能把批量命令退出 0 当作全部已忽略；再用 `git ls-files` 单独检查索引。不能只凭规则存在就宣称原型已排除；下层 .gitignore 或后置否定规则可覆盖上层规则，检测到冲突须先经批准解决或停止原型写入/合规完成报告。
5. 已跟踪的原型不会被 .gitignore 自动取消跟踪。先列出精确路径，只有获得对应批准后才执行 `git rm --cached`（目录需要递归选项）；保留本地文件，不删除文件、不重写历史。未获批准时报告此门禁未满足，不用 `git add -f` 绕过规则，也不自动替用户提交或推送。
6. 原型生成/移动后及准备提交前，再检查实际忽略结果与索引；索引中不得包含上述原型路径。非 Git 项目仍先维护 .gitignore，为后续初始化保留保护，但明确 Git 检查未执行，不自动初始化 Git。

所有写入此 managed block 的权限都仅用于原型版本控制保护，不扩大信息层写入权。原型被 Git 排除不代表已从历史提交中移除。

## Native manifest: fp-prototype/v1

以下是字段结构示例，不是可直接执行的模板。路径、命令、版本和 SHA256 都必须换成当前项目的验证值；无法确认时不伪造 ready manifest。

```json
{
  "schema": "fp-prototype/v1",
  "kind": "base",
  "mode": "project-native",
  "appId": "admin-web",
  "appRoot": "apps/admin",
  "framework": { "name": "vue", "version": "<actual-version>" },
  "sourceEntry": "src/main.ts",
  "mockEntry": "src/mocks.ts",
  "previewEntry": "preview/index.html",
  "commands": {
    "build": { "relativeTo": "project", "cwd": "apps/admin", "run": "<verified-build-command>" },
    "preview": { "relativeTo": "artifact", "cwd": ".", "run": "<verified-local-preview-command>" }
  },
  "sources": [{ "path": "apps/admin/src/AppLayout.vue", "sha256": "<actual-sha256>" }],
  "ownedFiles": [
    { "path": "src/main.ts", "sha256": "<actual-sha256>" },
    { "path": "src/mocks.ts", "sha256": "<actual-sha256>" },
    { "path": "preview/index.html", "sha256": "<actual-sha256>" }
  ],
  "baseReference": null,
  "dataMode": "mock-only",
  "networkPolicy": "deny-business-network",
  "scenarios": ["default", "empty"],
  "verification": {
    "build": "not-run", "preview": "not-run", "network": "not-run", "visual": "not-run",
    "evidence": null
  }
}
```

- `kind` 为 `base` 或 `change`。change 的 `baseReference` 必须含项目根相对 `path`（所选 app 的基座 manifest）及其创建该 change 时的 `sha256`。不能将不存在的基座冒充引用；无基座时由 fp-prototype-init 构建/确认后继续，或明确选择 standalone-html。base 可以省略整个 `baseReference` 键，视为 `null`。
- `appRoot`、`sources[].path` 和 baseReference 相对项目根；sourceEntry/mockEntry/previewEntry/entry/ownedFiles/evidence/directOpen.path 相对所在原型 manifest 目录。commands 的 relativeTo 只能是 `project` 或 `artifact`，cwd 按该根解析；`.` 仅作为根目录值。
- 所有路径使用 `/`，禁止绝对路径、`..`、URL、越界及通过 symlink/reparse-point 逃逸。命令字符串是**数据，不是执行许可**；先核对当前脚本内容、副作用、cwd 与批准范围，不能直接执行陌生 manifest 的命令。
- `sources` 记录实际消费的组件、样式、资源、providers、构建配置及 lockfile 等项目输入；`ownedFiles` 覆盖原型入口、Mock、配置、fixtures、静态资源和证据文件，排除 manifest 自身。路径采用实际文件的精确大小写，所有权按大小写精确匹配，避免跨平台别名漏检。SHA256 是文件内容摘要。
- node_modules、`.cache`、`.vite` 是可再生依赖/缓存，不是交付资产，不收录其树；运行所需内容必须构建进 preview 并列入 ownedFiles。归档前清楚列出这些缓存的处置并按批准排除，不能因目录整体移动把依赖缓存当成必要源码。
- verification 项仅可为 `not-run | passed | blocked`；有执行记录时 evidence 指向实际证据文件，记录命令/cwd、环境、来源版本、时间、结果及限制。写出 passed 字段不是已验证证明，消费者必须读证据并实时核对。
- 修改源码、Mock、配置、依赖或资产后，失效相关旧验证结论并重新构建/验证，再更新 hashes。不得只刷新 hash 把人工改动当成生成内容接受。

### static-modular manifest

`static-modular` 与 `project-native` 共用同一 `schema` 与产物位置，差异在 `mode` 及其条件字段。它没有构建步骤，因此 `delivery` 必须为 `no-build`，`commands.build` 必须为 `null`：

```json
{
  "schema": "fp-prototype/v1",
  "kind": "base",
  "mode": "static-modular",
  "appId": "admin-static",
  "appRoot": "ui",
  "delivery": "no-build",
  "entry": "examples/index.html",
  "commands": {
    "build": null,
    "preview": { "relativeTo": "artifact", "cwd": ".", "run": "<verified-local-preview-command>" }
  },
  "componentMap": [{ "source": "bk-button", "static": ".ao-button" }],
  "sources": [{ "path": "ui/src/assets/base/css/color.scss", "sha256": "<actual-sha256>" }],
  "ownedFiles": [
    { "path": "css/tokens.css", "sha256": "<actual-sha256>" },
    { "path": "js/network-guard.js", "sha256": "<actual-sha256>" },
    { "path": "js/components.js", "sha256": "<actual-sha256>" },
    { "path": "examples/index.html", "sha256": "<actual-sha256>" },
    { "path": "evidence/verification.md", "sha256": "<actual-sha256>" }
  ],
  "dataMode": "mock-only",
  "networkPolicy": "deny-business-network",
  "scenarios": ["default", "empty"],
  "verification": {
    "structure": "not-run", "preview": "not-run", "network": "not-run", "visual": "not-run",
    "directFile": "not-run", "evidence": null
  },
  "directOpen": { "relativeTo": "artifact", "path": "examples/index.html", "protocol": "file" },
  "scriptOrder": ["js/network-guard.js", "js/components.js"]
}
```

字段规则，`static-modular` 适用：

- `delivery` 必须为 `no-build`；`commands.build` 必须为 `null`。出现构建命令即视为模式声明与产物不符。
- `entry` 必填，指向可直接打开或预览的入口；base 与 change 都必填。change 还必须提供自己的 `sourceEntry` 与 `mockEntry`，本节逻辑与 Mock 归该 change 所有。
- `componentMap` 在 base 必填、change 可选：每行记录一个生产组件到静态类的映射（`source` → `static`），它是"静态资产仍然复用了真实视觉语义"的唯一可核对凭据，不得用无来源的自造样式替代。
- `scriptOrder` 必填且非空、不得重复；每一项都必须是真实存在且已列入 `ownedFiles` 的文件。**第一项必须是网络守卫**，在无构建环境下先于任何 UI/Mock 脚本安装拦截。
- `directOpen` 必填，`relativeTo` 只能是 `artifact`、`protocol` 只能是 `file`；`path` 必须存在并列入 `ownedFiles`。声明直接打开即接受校验：入口 HTML 不得使用 `type="module"`，`scriptOrder` 中每个文件不得含 ESM `import`/`export` 语句——classic script 是 `file://` 能加载的唯一脚本形态。
- `verification` 使用 `structure`（结构自检，替代 native 的 `build`），并可选 `directFile` 记录 `file://` 打开结果。
- 没有 `framework` 字段：静态基座映射的是组件库与设计 token，不是框架运行时。不得伪造 `framework` 来通过 native 校验。

**迁移**：`static-modular` 只有一个 canonical schema `fp-prototype/v1`，用 `mode` 区分渲染方式。任何自造 schema（例如 `fp-static-prototype/v1`）都不被校验器接受，读到时应报告为 `unsupported schema`，把 `schema` 改为 `fp-prototype/v1` 后重算受影响的 `baseReference.sha256` 与 `sources`/`ownedFiles` 摘要，不要新增第二套 schema。

可运行跨平台只读结构校验器与确定性工具（零依赖 Node.js，兼容 `${CLAUDE_PLUGIN_ROOT}/scripts/validate-prototype.ps1` 包装脚本）：
- 结构与新鲜度校验：`node "<plugin-root>/skills/_shared/scripts/fp.mjs" prototype validate --root <project-root> --path <relative-manifest-or-prototype.html> [--check-freshness]`
- 真实 SHA-256 差异核对/刷新：`node "<plugin-root>/skills/_shared/scripts/fp.mjs" prototype hash-manifest --root <project-root> --path <relative-manifest> [--apply]`
- Git 忽略受管块与逐路径校验：`node "<plugin-root>/skills/_shared/scripts/fp.mjs" prototype gitignore-guard --root <project-root> [--paths <csv>] [--apply]`

它按 `mode` 分派两种字段规则，不执行构建、预览或网络测试；写操作仅在明确批准后加 `--apply`；无 `node` 时按相同 schema/路径/摘要规则手工检查，不安装 Node.js 或 PowerShell 作为运行门槛。

## Init provisioning and refresh

**fp-prototype-init** 是此流程的执行入口，既可单独触发也可由 fp-init 调用；不要求重新运行完整 init。主 manifest 缺失时不创建它，仍可按批准建立基座。**manifest-section-only**：仅对已有主 manifest 的 `Prototype Bases` 小节按精确批准 diff 登记/更新，其余信息层内容不变。

**`approved-prototype-provisioning`** 是独立可选阶段，不属于 discovery、CodeGraph 或 settings 创建授权。先展示目标 app、参考页面、复用入口、模式选择（默认推荐 `static-modular`）、新增/覆盖路径、实际安装/构建/预览命令及 cwd、依赖/lockfile/配置影响、Mock/截图范围，再让用户选择构建、仅报告或跳过。任何未列明副作用须重新取得授权；缺少环境不能静默安装或升级。

批准后按模式依次执行。**`static-modular`（默认）**：

1. 选择一个代表性现有页面，读取它的组件用法、布局、CSS/tokens 与视觉来源，提炼需要复刻的结构与密度。
2. 在基座目录创建静态资产：`css/tokens.css`（设计 token）、`css/layout.css`（页面骨架）、`css/components.css`（组件静态类）。token 必须来自真实来源（既有 scss/token 文件、`settings/prototype-style.md`、Figma 或截图），不得凭印象编造配色与间距。
3. 编写 `componentMap`，逐行记录生产组件到静态类的映射；没有对应静态类的组件不得出现在演示页面里。
4. 编写 `js/network-guard.js` 作为 `scriptOrder[0]`：在无构建环境下同样禁用 `fetch`/`XMLHttpRequest`/`WebSocket`/`EventSource`，并暴露 `window.__FP_PROTOTYPE__` 标记 mock-only 与 no-build。
5. 编写 `js/components.js` 等渲染助手与 Mock 场景，随后创建入口 HTML。入口只使用 classic script，不使用 `type="module"`、ESM 导入或 CDN。
6. 按下一节做结构自检、直接打开、网络与视觉验证，写入 evidence 与真实 hashes。

**`project-native`（显式选择时）**：

1. 选择一个代表性现有页面，读取它的组件导入、布局、CSS/tokens、资源与所需上下文，限定复用范围。
2. 在基座目录创建同框架独立入口和构建配置，优先复用原配置可安全共享的部分。不要直接挂载会启动真实鉴权/轮询/埋点的应用根；先隔离 UI 壳。
3. 创建必要的本地 Mock 与明确命名的场景。Mock 初始化完成后才动态加载应用入口，避免应用模块先发请求。
4. 运行已批准的构建并生成 `preview/index.html` 及本地资源；缺少文件/构建失败时报告阻塞，不创建假成功文件。
5. 按下节进行预览、网络及视觉验证，记录证据与 metadata。manifest 主索引的基座引用必须在此次明确批准的写入范围内；settings 仍逐文件批准。

两种模式共同收尾：报告基座路径、源码、预览方式、实际验证结果与限制。未完成视觉验证可报告可运行草稿，但不能说高保真就绪；失败/跳过不阻塞 manifest-only 信息层。

运行 `/fp-prototype-init`（或由 fp-init 委托）时仅检查选定基座：实时比较 sources、ownedFiles 和现有 metadata，区分源变化与人工修改，先展示差异和刷新范围，批准后刷新。已评审的 change 不自动迁移、不改旧 preview；其它 app 不批量刷新。信息层 `.freshness.json` 仍只管 project facts，不承载基座状态。

## Change-local incremental generation

1. 解析已有原型并保留既有模式；新原型在已有前端默认选择 `static-modular`，读取当前 app 的基座。有索引/明确 app-id 时只检查精确基座路径；无索引且 app-id 未知时，仅列基座目录的一层名称供选择，再核对选中 manifest 的 appRoot，不读取所有基座源码。找不到就交给 `/fp-prototype-init`，不要求重跑完整 init，不在 PRD 中偷偷创建项目基座。
2. 用 `CheckFreshness` 或等价检查核对项目输入、基座自有文件和引用版本。源过期/人工冲突不得自动覆盖；可经确认仅查看旧静态结果，但新源码增量必须先解决与当前依赖的不匹配。
3. 展示 change 原型路径、模式、基座引用、输入来源、增量范围、Mock 场景、命令/cwd 和副作用；写入门禁仍由 fp-prd/grill-me 拥有。初始化基座的批准不授权任何新需求。
4. `static-modular`：在 change 的 `prototype/` 中复制所需的静态资产快照（css/js/network-guard）并记录 baseReference，然后只新增本需求自己的 `src/app.js`、`mocks/scenarios.js` 与 `preview/index.html`；`scriptOrder` 必须保持守卫第一、其余按依赖顺序追加。`project-native`：复制必要的自有原型源码/配置/fixtures 快照，并记录 baseReference。两者都不直接依赖共享基座里可变的运行时代码，也不复制依赖目录。对项目组件的只读引用仍记录到 sources。
5. 修改本需求相关的源码，保持其它区域不变。路径/构建输出重新绑定到 change，不沿用指向基座的 outDir；禁止直接补丁修改 preview 的压缩 JS/HTML。
6. 运行已批准构建（`static-modular` 无构建步骤，改为结构自检、直接打开与网络检查）及下节检查，更新本 change 的 manifest/证据。最终报告源码入口、预览 URL/命令、基座版本、已确认场景和实际限制。

原型源码/配置写入同样遵循 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/codegraph.md`：已有图标记 dirty-after-write 后停止查询旧图，返回前执行一次 post-write-sync；失败不阻塞主流程，无图不建图。

## Mock, preview and fidelity gate

- 全部业务数据/状态仅由本地合成或明确批准脱敏的 fixtures/Mock 驱动；预览显示模拟环境标识。保留真实 UI 组件，不复制真实账号会话、cookies、storageState、`.env` 值或客户数据。
- **build-time** 与 **browser-time** 都不能访问真实业务服务。SSR/Server Components 的构建期 fetch 不会被浏览器 MSW 自动接管；请求时动态功能须有显式隔离方案，做不到就报告不支持，不改变原项目技术栈强行导出。
- `deny-business-network`：默认阻止未模拟的业务 API、WebSocket、EventSource、埋点/支付等访问；只允许本地预览所需的模块/静态资源/开发服务。MSW 接入本身不是隔离证明；未覆盖请求必须报错并阻断验收，不能静默透传。先启用拦截再加载 UI，检查网络记录。`static-modular` 无构建步骤，拦截由 `scriptOrder[0]` 的 `js/network-guard.js` 承担，且必须校验器可核对（首脚本含 `__FP_PROTOTYPE__`）。
- 不依赖真实后端或外部 CDN。资源本地化；需要授权的外部字体/素材先说明，缺失时标注限制。`static-modular` 承诺入口可 `file://` 双击打开，因此不得出现 `type="module"`、ESM 导入或 CDN 引用；其它模式单独使用 localhost 静态服务/项目已验证预览器，不承诺任意包可双击 `file://`；确认端口、资源 base、导航与深链刷新策略。
- 构建检查：命令退出成功、preview 入口/引用资源存在。`static-modular` 的等价检查是结构自检通过的 manifest、`file://` 入口可打开且三个顺序脚本加载无阻塞错误。预览检查：独立启动、控制台无阻塞错误、目标场景及关键交互可操作。网络检查：包括加载/提交/错误路径，无真实业务请求。
- 视觉检查：与原项目代表性页面/明确标注的受控视觉参考对照，固定 viewport、主题、字体、内容及浏览器环境；核对布局、字号/密度、资源、滚动和浮层。不能拿原型自身截图通过证明还原，也不能自报未经测量的相似度。`static-modular` 的静态类不是生产组件包，只证明已对照的结构、token、密度与交互语义，不证明每个组件变体的像素一致。
- 需要浏览器但不可用时走既有能力/安装批准路径，报告未验证，不将静态校验冒充视觉成功。
- **not real E2E**：原型 Mock/交互/视觉证据保存在原型自己的 evidence 文件，不填入 `.fp-execute/e2e` 真实覆盖矩阵；不替代生产权限、后端业务或 Figma 专属证据。原型确认只涵盖演示内容。

## Consumer and archive resolution

读取原型前检查互斥/不完整状态。原型不随 Git 提交，其他 checkout 缺少本地原型是预期情况：报告 local-only 未提供，普通 PRD 正文读取可继续；确实需要原型操作或验证时，转到基座初始化/需求原型生成，不能冒称已查看或验证。已有 prototype 目录缺 manifest 的结构冲突仍须阻止使用。

两种带 manifest 的模式都读取 manifest、相关场景源码和 evidence，入口用于交互/视觉参考；不能把源码/fixtures 当成批准的业务规则或生产实现。`static-modular` 额外核对 `componentMap` 与 `scriptOrder`：静态类必须能追溯到生产组件，守卫必须仍在首位。legacy 保持原单文件规则：内联 HTML/CSS/JS、本地模拟、无 CDN/业务后端。

归档时整个 change 原型目录一起移动，不删除基座或重写其它 change。先检查相对资源/入口和实际本地预览能否在目标归档路径工作；artifact-relative 命令 cwd 随位置解析，project-relative 的旧源/命令可过期，不自动改写执行。静态可查看与源码可重建分开报告；缺旧源可保留静态查看，但不能声称可重建。重建仍须核对 sources/baseReference、新鲜度和命令授权。`static-modular` 归档后仍可直接 `file://` 打开，这是相对 native 的额外优势，但仍须人工确认一次而不是假定。
