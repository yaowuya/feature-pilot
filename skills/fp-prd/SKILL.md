---
name: fp-prd
description: Use when a user explicitly invokes /fp-prd or $fp-prd, or explicitly asks to create, write, revise, or complete a PRD or product requirements document.
---
## FeaturePilot workspace and information layer

插件资源锚定、`${CLAUDE_PLUGIN_ROOT}` 路径映射与缺失即停止规则见 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md`；不要在消费者项目中搜索 `skills/**`。

Read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md` once before acting; it owns root resolution, `fp-docs/manifest.md` read order, lazy context, stale-intel evidence, precedence, neutrality, compatibility, and artifact ownership.

Read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/artifact-layout.md` before resolving, creating, or revising the PRD. It owns canonical form selection, fragment manifest rules, size limits, conflict handling, and Producer/Consumer resolution.
---

# FeaturePilot PRD

`fp-prd` turns a product idea, pain point, user story, or rough requirement into a PRD artifact.

It only creates product requirements artifacts:

- small PRD: `fp-docs/changes/<slug>/prd.md`; or
- split PRD: `fp-docs/changes/<slug>/prd/00-index.md` plus indexed fragments;
- optionally one prototype: native `fp-docs/changes/<slug>/prototype/manifest.json` with editable framework source, Mock and `preview/index.html`, or legacy `fp-docs/changes/<slug>/prototype.html`.

`prd.md` and `prd/00-index.md` are mutually exclusive forms of one logical template. Select exactly one before writing. 原型独立于 PRD 的 small/split 表示；涉及原型时读取 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/prototype-contract.md`，它拥有模式选择、基座、路径、构建与验证规则。

It supports two order modes:

1. **PRD-first mode（默认）**：确认需求，批准后写 PRD，再按明确选择交付随附原型。
2. **Prototype-first mode（原型优先）**：仅在用户明确选择先看页面或先做原型时，先确认、生成、评审原型，再补齐需求并单独批准 PRD。A UI-heavy idea never selects this mode by itself.

It must not create `proposal.md`, `design.md`, or `tasks/`, and must not enter production implementation or modify shared prototype bases.

## Deterministic CLI helpers

```text
node "<plugin-root>/skills/_shared/scripts/fp.mjs" artifact resolve --change fp-docs/changes/<slug>
node "<plugin-root>/skills/_shared/scripts/fp.mjs" artifact validate --change fp-docs/changes/<slug> --mode Producer
```

When prototype mode is explicitly selected, also run `fp.mjs prototype validate|hash-manifest|gitignore-guard` per `prototype.md` (with `--apply` only after explicit approval). If `node` is unavailable, apply `artifact-layout.md` and `prototype-contract.md` manually without installing Node.js.

## Product-first contract

`fp-prd` owns a **product-first** interview-to-PRD path. 本契约是该路径的语言、事实和原型边界权威；`fp-prd-grill-me` 拥有提问与分类，`prd-template.md` 拥有写作槽位与自检。

### PRD audience and product-language gate

PRD 的默认读者是产品经理、业务方、设计师和研发评审者。PRD 只描述 Who / Why / What / Rule / Outcome，不描述 How。

除非用户明确要求技术型 PRD，PRD 正文不得包含：

- 源码路径、文件名和行号；
- 类名、函数名、模型名、接口名和字段设计；
- 数据库、队列、事务、序列化和框架实现；
- 构建命令、端口、SHA、Git 状态和验证计数。

实现方式进入 proposal、design 和 tasks。原型技术信息由 `prototype/manifest.json` 与原型 evidence 独占。

### Code-fact consumption boundary

代码探索结果只能回答：

- 当前用户能做什么、不能做什么；
- 当前行为有哪些兼容约束；
- 哪些能力需要前后端共同变化。

代码探索结果不能回答：

- 目标用户要什么、MVP 含哪些新能力；
- 模块应拆分、合并还是新增；
- 哪种生命周期、权限或版本策略正确；
- 用户是否希望保留当前限制。

### Fact conversion

消费 `fp-explore` 结果后、进入访谈前，按顺序转换：

1. 提取 `prd-product-surface-facts` 中用户可见、可操作、可感知的行为；
2. 删除实现标识（成员名、路径、接口、字段、命令）；
3. 将该现状改写成产品语言；
4. 保留 `prd-implementation-evidence` 给后续 proposal/design，不写入 PRD；
5. 禁止把实现能力直接写成目标范围，禁止用现有枚举、模块或字段决定 MVP 边界。

### Prototype selection gate

`UI-heavy` 只用于推荐原型，不切换模式。进入原型必须满足以下任一条件：

1. 用户明确要求先看原型；
2. 用户在原型选择中选择了轻量产品线框或可运行交互原型；
3. 当前唯一阻塞项只有可视化才能确认，且用户批准该成本。

未获用户选择前不创建任何原型工程、不安装依赖、不运行构建或预览。

### Report layering

默认完成汇报只面向产品读者，包含：PRD 入口、核心产品范围、原型入口（若有）、非阻塞问题、`/fp-start <slug>`。原型技术元数据、构建/浏览器/视觉检查与 Git 状态保留在 manifest/evidence 与内部报告中，仅在用户询问时展开。

## Input

If input is empty, stop and ask for one sentence describing an idea, pain point, goal, or user story. Do not explore files or create anything.

## Required Interview Skill

Before writing any PRD file, load and follow `fp-prd-grill-me`.

`fp-prd-grill-me` is responsible for questioning, code-fact exploration limits, blocking decisions, recommended answers, answer-format instructions, ambiguity handling, correction handling, and confirmation gates. `fp-prd` is responsible only for the PRD path, template, prototype rules, self-review, and handoff.

### Targeted revision

明确修订现有 PRD 时，先于代码探查和访谈定位原稿。只解析用户指定或当前已明确的 slug，目标缺失或有歧义就先澄清，不遍历历史、不另建同名变更。

1. 按 Existing artifact and conflict handling 检测双形态、残缺索引或旧路径。有效时读取完整 `prd.md`，或按 manifest order 读齐全部分片，核对唯一归属。先询问修订、替换或取消。选替换回到正常访谈，取消立即停止。
2. 修订时交给 `fp-prd-grill-me` 原稿依据、本次差异、波及的流程、规则、验收与章节。沿用有明确来源且未受影响的已确认决定，只补问新增、变化、冲突或证据不足的阻塞项。原稿中的假设仍是待核实的假设。保留批量审阅、逐项确认和本次独立写入批准。
3. 摘要列原文、拟改内容、受影响章节及路径。写前复核原稿未变，若有变化，重算差异并重新确认。按批准范围只改相关章节、分片和必要的索引，保持无关内容与形态，仍对整份逻辑 PRD 做全文自检。

### Shared code-fact exploration

仅当非空输入涉及现有产品、页面、API、模型、权限或兼容行为，且代码事实有助于降低技术不确定性时，在访谈前按 workspace 的 `fp-explore loader` 使用以下 `prd-facts` 块调用一次 `fp:fp-explore`。纯新项目（purely greenfield）跳过代码探查。

<!-- fp-explore-invoke
profile: prd-facts
objective: Establish existing user-visible behavior as product-language current behavior, plus implementation entrypoints, interface/data facts, adjacent product patterns, and technical constraints relevant to this PRD input without deciding requirements, scope, acceptance criteria, or prototype expectations.
caller: fp-prd
active-slug:
caller-owned-context:
  - current non-empty user input and already confirmed product facts
scope-include:
  - user-named pages, routes, APIs, models, permissions, components, and tests
scope-exclude:
  - unrelated fp-docs/changes, archive, and history
budget-profile: small
return-shape: profile-default
external-research: not-authorized
approved-research-boundary:
-->

按 Fact conversion 将 `verified-facts` 中的现状转成产品语言。`prd-technical-constraints` 只约束可行性，`prd-product-decisions` 留给访谈。`fp-prd` must never self-answer Bucket C.

### Hard interview gate

`fp-prd` is a requirements-interview workflow, not a one-shot PRD generator.

Before creating any directory or file, the assistant must complete the `fp-prd-grill-me` Batch Confirmation Mode unless one of these explicit exceptions applies:

1. Answers from the PRD interview plus explicit approval of the confirmation summary.
2. A user-provided complete PRD that already covers all PRD-blocking decisions, plus explicit approval to normalize it into the template.
3. An explicit user instruction such as “无需提问，按以下假设生成” or “直接按你的假设生成”, in which case every assumption must be listed in the confirmation summary before writing.

一般路径必须先批量审阅 Bucket A/B，再逐项询问 Bucket C。Bucket A holds only user-stated decisions, verified current behavior and wording with no impact. Bucket B 只含容易撤销且不改变数据、权限、生命周期或验收的展示默认值。其余交给用户逐项决定。即使没有待问项，也要按访谈规则批量确认，之后单独取得写入批准。

Writing `fp-docs/prd-*.md`, `fp-docs/*.prd.md`, or any PRD outside the canonical pair `fp-docs/changes/<slug>/prd.md` / `fp-docs/changes/<slug>/prd/00-index.md` is invalid. If such a legacy path exists, offer to migrate or regenerate into one canonical form; do not keep writing to the legacy path.

The generated logical PRD must use the Mandatory PRD Structure exactly. Do not rename, merge, remove, reorder, or add top-level sections. Do not replace required headings with synonyms. Do not change required table columns. The PRD may add rows and may repeat `3.N <功能名称>` blocks for multiple features, but every newly generated feature block must keep the exact four subsections `功能说明` / `交互逻辑` / `异常处理` / `原型` together in one owner file. Historical blocks with `页面元素` and `3.N.5 原型` remain readable; do not add that legacy field to new PRDs.

## Context Budget and Lazy Reads

以工作区契约为准，只用 `fp-docs/manifest.md` 作索引。按本轮决策选读相关配置和已登记的 `intel/unknowns.md`、`intel/decisions.md`（absence is not a blocker）。普通缺口作为 change-local unknowns 交给访谈。不得批量读项目资料、无关 change、归档或历史。

旧版资料和新鲜度未知的 intel 仅用于定位。以当前代码核实，只在影响决策时报告差异。需要刷新时建议另行运行 `/fp-init`（supported-init-rerun），本流程不维护项目级资料。仅原型工作选择对应应用的基座、样式和证据。

## Business closure gate

在两种模式中都遵循 `fp-prd-grill-me` 的 Business-first analysis：先确认业务如何运行，再把已确认规则落到页面与交互。`fp-prd-grill-me` 拥有分析顺序与决策门禁，输出模板拥有内容落点与自检；不新增业务分析产物。

- PRD 确认摘要必须概括现状/目标流程、变化与范围、角色/系统影响、适用的业务状态/规则/异常闭环，以及不改结论的依据；简单功能按访谈规则缩减，不虚构复杂流程。
- 原型确认只覆盖已演示的行为。原型未展示的业务规则、后台能力和异常处置仍由访谈确认，不能从画面反推为产品事实。
- **业务闭环门禁：** 影响范围、风险或验收的未知事项解决后才进入最终 PRD 写入确认；3–5 只是提问目标，不是问题上限，也不为凑数提问。未决事项不可伪装成非阻塞问题；明确授权的假设须在摘要和 PRD 对应位置标明。
- 业务对象、关系语义和生命周期在页面问题之前确认；原型画面不能反推为产品事实。

## Process

### 访谈与原型选择

1. 指定修订先执行 Targeted revision。按 Shared code-fact exploration 判断是否探查现状，有足够依据提出下一个产品问题即停止。两种模式都加载 `fp-prd-grill-me`，遵循其业务优先顺序和确认规则。
2. 应用 Prototype selection gate。需要用户选择且尚未明确时，present the three options (直接写 PRD / 先做轻量产品线框 / 先做可运行交互原型)，等待明确选择。复用本次明确答复，不用推荐代替选择。
3. 仅当选择原型、明确原型优先或需处置既有原型时，读取 `${CLAUDE_PLUGIN_ROOT}/skills/fp-prd/prototype.md`，在解析原型前遵守共享 prototype-contract。其他情况跳过原型详情。仅选择先看原型时才进入 Prototype-first，按该分支单独批准生成并评审，确认原型后补齐未演示的业务决策，再返回下方写入确认。

### PRD 写入确认

1. 保留修订目标，新建时生成 kebab-case slug。按下方冲突规则核对目标，只询问尚未确认或已变化的处置。按 artifact-layout 选择形态，default to the small form。仅超限、明确批准或项目设置要求时才拆分。保留已有形态，转换需单独明确批准。
2. 展示业务闭环、已确认决定、假设、非阻塞问题、原型选择、入口、分片归属和修订差异。列出所有覆盖、转换和删除影响。随附原型必须列出该分支要求的全部副作用。Wait for explicit user approval. 访谈确认、选择修订或确认原型均不授权写 PRD。
3. 批准后按 PRD output contract 加载规则和模板，只创建必要的变更路径。保持固定六章、表头和完整功能块，分片按清单直接写入，不机械切割整稿。PRD-first 如有获批随附原型，再按原型分支交付。原型入口由对应功能块 `3.N.4 原型` 唯一持有。
4. 对完整逻辑 PRD 自检，再按 Report layering 汇报。不创建或修改项目级 manifest、settings 或 intel。

### Existing artifact and conflict handling

Before every PRD write or revision, check `prd.md`, `prd/`, and `prd/00-index.md`:

- If `prd.md` and `prd/` both exist, stop: PRD has no compatible dual-form legacy mode. Ask the user to authorize a migration that transfers all unique content into one canonical form, validates it, and removes the obsolete path.
- If `prd/` exists without `prd/00-index.md`, stop and report the incomplete split artifact.
- If exactly one canonical form exists, preserve it unless the confirmed content requires conversion. State the conversion and obsolete-path removal in the pre-write summary and wait for explicit approval.
- For an existing canonical artifact, confirm revise, overwrite/replace, or cancel once for this operation. Do not append content outside the logical template.
- If `prototype.html` or `prototype/` exists, load the prototype branch above, check both forms and confirm disposition before reuse or changes. Conflicting or incomplete forms block prototype work.

A conversion must transfer all unique content, validate the new logical artifact, and remove the old form before completion so `prd.md` and `prd/` never remain together as Producer output.

## PRD output contract

Do not load the shared writing contract or output template during interview turns. After the final PRD confirmation summary is explicitly approved and immediately before writing, read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/document-style.md` completely, then read `${CLAUDE_PLUGIN_ROOT}/skills/fp-prd/prd-template.md` completely. Apply the shared contract to the complete logical PRD without changing the Mandatory PRD Structure, confirmed product content, or product-language gate.

- Small form writes only `prd.md`.
- Split form writes only `prd/00-index.md` and its listed Markdown fragments. Its authoritative fragment manifest uses `| Order | File | Kind | Owns |`; every sibling fragment is listed exactly once, and the index owns navigation/ownership metadata only.
- The two forms are mutually exclusive. Every generated Markdown file, including the index, is at most 500 lines and 30,000 characters.
- Logical concatenation in fragment manifest order must pass logical template validation against the exact Mandatory PRD Structure. Every mandatory heading and table has exactly one owner and appears in canonical order.
- Keep every complete `3.N` feature block in one fragment. Other fragments link to an owner instead of duplicating detailed content.

## Self-Review

Run the structure, product-language, business-closure, and document-readability checklists in `${CLAUDE_PLUGIN_ROOT}/skills/fp-prd/prd-template.md` over the complete logical PRD. For split form, parse the fragment manifest, read every listed fragment in exact order, reject missing/unindexed/duplicate-owner fragments, and run all four checklists plus the same logical template validation over the manifest-ordered logical PRD. Follow Invalid Output Recovery for defects. If a failure exposes an unresolved product decision, return to `fp-prd-grill-me` and obtain an updated confirmation summary before revising. Report completion only after all four checklists pass.

## Invalid Output Recovery

全文检查只在本次批准范围内自动修复。若其他章节、分片或原型也需要改动，保留未授权内容，列明问题和最小修订差异，等待另行批准。排除缺陷并通过全文自检前不得报告完成。

Within that scope, correct structural drift or product-language leakage using the Mandatory PRD Structure and confirmed content. Remove implementation detail from product prose. Repair confirmed interactions only for an approved prototype and rerun its applicable checks.

## Output

Every successful PRD completion response MUST end with a clearly labeled next-step prompt containing this exact copyable command:

```text
/fp-start <slug>
```

Replace `<slug>` with the completed change slug when it is known. This prompt is required, not optional: never omit it when summarizing, keeping the response concise, reporting a prototype, or reporting non-blocking open questions.

Report through the Report layering contract, by default only:

- PRD canonical entrypoint: `prd.md` or `prd/00-index.md`.
- Core confirmed product scope.
- Prototype entrypoint, when one was generated.
- Non-blocking open questions.
- Required next step: explicitly tell the user they can run `/fp-start <slug>` to resolve the PRD through the shared artifact-layout contract, read split fragments in manifest order when present, and continue into design, planning, and development.

Keep build commands, ports, base versions, hashes, Git state, verification counters, and browser/visual logs in prototype manifest/evidence and the internal report; expand them only when the user asks. For a first greenfield/standalone prototype without registered style, recommend style extraction through `/fp-init`; do not repeat this for an existing native base.
