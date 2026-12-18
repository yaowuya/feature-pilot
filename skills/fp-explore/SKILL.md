---
name: fp-explore
description: Use when a user asks to investigate repository facts, behavior, options, constraints, or risks without modifying files or advancing a FeaturePilot workflow.
---
## FeaturePilot workspace and information layer

插件资源锚定、`${CLAUDE_PLUGIN_ROOT}` 路径映射与缺失即停止规则见 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md`；不要在消费者项目中搜索 `skills/**`。

Read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md` once before acting. It owns root resolution, manifest-first lazy context, stale-intel handling, evidence precedence, neutrality, compatibility, and artifact ownership.

Read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/artifact-layout.md` only when the objective names or depends on a current FeaturePilot artifact, change slug, stage, or canonical artifact path. Consume that contract only to resolve existing artifacts; never create, migrate, repair, split, finalize, or archive them.

# FeaturePilot Explore

只读调查事实、约束、选项与风险。公开输入为 `mode: standalone`，内部请求按 caller/profile 一一匹配。调查结果和建议不构成批准。范围、提问、决策、实施、验证、恢复和阶段推进由调用方负责。

## 按输入加载

自然语言只走公开模式。内部请求先校验下方调用契约（含研究授权），通过后只读匹配行的文件。切换 profile 时重新校验，不预读其他分支。缺失资源按 workspace 规则停止。

| 输入 | 必读规则 |
| --- | --- |
| `standalone` (at most one substantive question per turn) | `${CLAUDE_PLUGIN_ROOT}/skills/fp-explore/references/standalone.md` |
| `fp-quick` + `quick` | `${CLAUDE_PLUGIN_ROOT}/skills/fp-explore/references/quick.md` |
| `fp-prd` + `prd-facts` | `${CLAUDE_PLUGIN_ROOT}/skills/fp-explore/references/prd-facts.md` |
| `fp-start` + `start-routing` | `${CLAUDE_PLUGIN_ROOT}/skills/fp-explore/references/start-routing.md` |
| `research` 附加规则，仅在提议外部研究、验证授权边界或使用批准的外部来源时读取 | `${CLAUDE_PLUGIN_ROOT}/skills/fp-explore/references/research.md` |

调用只授权本地调查。外部搜索、URL、远端 Git、注册表与网络文档须另获明确的有界批准。内部请求默认 `not-authorized`，有缺口返回调用方，禁止自行联网或向用户提问。

## Internal invocation contract

A caller supplies exactly one block. Unknown fields, missing fields, invalid enums, invalid pairs, mutation objectives, or malformed research authorization fail closed.

<!-- fp-explore-invoke
profile: prd-facts|start-routing|quick
objective: <bounded investigation question>
caller: fp-prd|fp-start|fp-quick
active-slug: <caller-resolved slug or empty>
caller-owned-context:
  - <zero or more user-confirmed or caller-authorized facts>
scope-include:
  - <zero or more paths, modules, symbols, interfaces, commands, or tests>
scope-exclude:
  - <zero or more explicit exclusions>
budget-profile: tiny|small|standard|max
return-shape: profile-default
external-research: not-authorized|approved
approved-research-boundary: <complete approved boundary or empty>
-->

`active-slug` is caller-owned; `fp-explore` never generates or normalizes it. Caller context may narrow scope but cannot weaken read-only, research, artifact-ownership, validation, or confirmation rules.

Invalid internal input must fail closed before investigation: do not infer missing values, select a default profile, fall back to standalone, or ask the end user directly. Return `profile: invalid` only when the supplied profile is missing or unknown; otherwise preserve the recognized profile and identify the invalid field in `next-caller-action`.

## Internal return contract

Every internal invocation produces exactly one caller-owned result using the schema below. This is an internal handoff, not a user-facing response. Use `none` for empty common fields and `n/a` for non-applicable profile fields.

Delivery follows the actual runtime boundary:

- **Same-context skill loading** (`Skill` or reading this file): keep the result in the current context and resume the caller without emitting a chat reply. Loading a skill does not create a private return channel.
- **Private return channel** (an already-established agent/tool result consumed by the caller): return exactly one block through that channel. The caller consumes the fields and presents its own user-facing response.

Apply these rules to complete, partial, blocked, and invalid results. User-facing output belongs to the caller: concise conclusions, necessary risks or blocking questions, and the caller's next step. Keep invocation/return blocks and raw field dumps out of chat; HTML comments and code fences are not private channels. Do not create a file to hide or transport the result, or spawn an agent just to obtain a private channel. Public standalone exploration keeps its conversational output.

<!-- fp-explore-return
profile: prd-facts|start-routing|quick|invalid
status: complete|partial|blocked
objective: <original objective or concise restatement>
inspected-scope: <files, symbols, artifacts, and commands actually inspected>
budget-status: within-budget|budget-exhausted:<counter>|not-started-invalid-invocation
verified-facts: <facts with path:line evidence where available>
inferences: <inferences with high|medium|low confidence and supporting evidence>
risks: <risks, conflicts, or none>
blocking-questions: <caller-owned questions or none>
external-research: not-needed|not-authorized|proposed|completed
external-research-gap: <bounded local-evidence gap or none>
next-caller-action: <recommended caller action>
profile-fields:
  prd-product-surface-facts: <required for prd-facts, otherwise n/a>
  prd-implementation-evidence: <required for prd-facts, otherwise n/a>
  prd-technical-constraints: <required for prd-facts, otherwise n/a>
  prd-product-decisions: <questions for the user, never answers; otherwise n/a>
  start-active-stage: <required for start-routing, otherwise n/a>
  start-route-assessment: quick|full|needs-prd|needs-proposal|blocked|n/a
  start-reusable-context: <verified facts safe to pass downstream; otherwise n/a>
  quick-candidate-files: <required for quick, otherwise n/a>
  quick-reusable-patterns: <required for quick, otherwise n/a>
  quick-verification: <required for quick, otherwise n/a>
  quick-scope-assessment: fits-quick|fits-minimal-slice|recommend-fp-start|blocked|n/a
-->

A recognized profile keeps its profile-specific fields even when blocked. Invalid invocation uses `status: blocked`, `budget-status: not-started-invalid-invocation`, and `n/a` where a profile field cannot be determined.

一次内部请求只返回一个结果。遇到阻塞、授权缺口或预算耗尽时交还调用方。可缩小目标后重入并复用仍有效的证据，不扩大当前范围。

## Progressive low-context inspection

非空 standalone 和全部内部请求均遵守下列顺序与预算。先定位，证据足够即停止。Broad read permission is not an explicit request for comprehensive full-file review.

### Stage 0 - CodeGraph fast path

仅在定位代码、符号、调用链、数据流或影响范围时，按 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/codegraph.md` 走 `MCP -> CLI -> native search`。只查当前项目根目录的 `.codegraph/`，缺失、失效、精确非代码检索或任一步不可用时 `fall back to Stage A`。本流程不安装、不配置、不首次建图。遵循 `at most one status check` 和一次必要的查询前同步，`do not run status again after sync`。只读宿主不允许缓存更新时跳过同步并回退。复用本工作流健康状态，故障只记录一次。

优先 `codegraph_explore`，否则用 `codegraph explore --path <project-root> --max-files <budget> <query>`。候选剩余上限为零则跳过。图查询计一次搜索，路径、摘录、整读和文件照常计数。结果仅作 `navigation-hint-only`，到 Stage C 核对 current source、测试或命令输出。候选不足时继续 A/B。

### Stage A - Glob candidate paths

把目标转成路径、符号、路由、字段、命令和测试名。先用 Glob 或等价路径搜索，按直接相关性筛选。排除依赖、缓存、生成物、大型 fixture、历史归档、二进制和未授权内容。仅路径即可回答时直接引用。

### Stage B - Grep symbols and hit lines

候选范围内先精确查符号、导入、调用、路由、字段和测试。无命中最多按证据扩展一次同义词、命名或路径。记录路径和行号，命中足够则直接引用，不批量打开匹配文件。

### Stage C - ranged Read around evidence

默认 `80-160 lines`，围绕命中取最小完整语义单元，边界可缩短。跨边界可补相邻窗口。记录实际区间，无新证据不重复读取。冲突时先查调用方和测试。

### Stage D - justified full-file Read

先补同一单元相邻部分、搜索缺失定义或用例、再读第二个针对性窗口。应用源码、测试或配置已知或可安全判断为 over 300 lines 时默认禁止无界整读。统计行数或结构计一次检查。整读须至少满足一项：

- 不超过 300 行且整体结构直接相关。
- 分散的控制流或数据流无法通过窗口可靠重建。
- 注册、导入副作用、生命周期、路由或配置依赖全局顺序。
- 单文件组件各部分紧密耦合，分读会遗漏关键交互。
- 两个相关窗口仍有冲突或影响结论的缺口。
- 用户明确要求全面审查该文件，仍遵守预算和安全边界。

Before any unbounded Read, state the missing evidence, why search or ranged windows cannot resolve it, and why global structure matters. Do not use Bash to dump a whole file or bypass the threshold. 无法安全分段时改用检索或报告局限。

### Supplemental read counters

所有非空调查记录进入内容调查的 `candidate paths`、分段读取的 `local read windows`、应用源码/测试/配置的 `unbounded application-file reads`。每个窗口独立计数，随后整读再计一次。根指令、短索引、明确短小的 FeaturePilot 契约不计应用整读，仍计不同文件数。Any tool that returns application-file content follows the same accounting by semantic effect. 仅 quick 另有硬上限，见当前分支。

只并行已知范围且独立的路径、内容搜索和分段读取。跨模块的 standalone 调查仅可对独立范围使用只读子代理，遵守同一边界并返回摘要、路径、行号、区间、计数及未查范围。

## Budget profiles

| Budget | File reads | Searches/static inspections | Local Git inspections | External sources |
|---|---:|---:|---:|---:|
| `tiny` | 6 | 4 | 1 | 0 unless approved |
| `small` | 12 | 8 | 2 | 0 unless approved |
| `standard` | 24 | 14 | 3 | 0 unless approved |
| `max` | 40 | 20 | 5 | 0 unless approved |

Defaults are `small` for `prd-facts`, `standard` for `start-routing`, and `small` for `quick`. `max` requires a concrete cross-module reason. Budgets are maxima, not quotas.

A distinct file content read counts once. A filename/content search, directory listing, static config query, or observational command counts as one inspection. Each local read-only Git command counts once. Each fetched external source counts against the approved source maximum.

On exhaustion, return `complete` only if evidence answers the objective, `partial` if only part is supported, or `blocked` if no reliable conclusion is possible. List uninspected areas; never fill gaps by guessing.

## Evidence classification and context precedence

区分事实（尽量附 `path:line`）、推断（high/medium/low 和依据）、风险、未知与用户决策。按当前明确指令、调用及确认上下文、当前代码/测试/接口/本地 Git、获准的本次产物、共享契约、历史提示的顺序判断。intel 仅供导航。代码可否定现状假设，不能改写已确认目标。说明冲突，缺口交还用户或调用方。

## Read-only and sensitive-data boundary

Allowed: file/directory reads, content/symbol search, local read-only Git inspection, relevant current artifact/config/interface/test reads, demonstrably state-neutral observational commands, diagrams, option comparison, blocking questions, bounded approved external research, and handoff recommendations.

Prohibited:

- create, edit, move, or delete any file;
- modify code, tests, configuration, dependencies, settings, intel, manifests, archives, or history;
- create PRD, proposal, design, task, plan, note, exploration artifact, or `fp-docs/changes/` content;
- run formatters, generators, migrations, installers, updates, or write-mode tools;
- run builds, tests, servers, bundlers, or previews expected to create caches, coverage, snapshots, compiled output, or service state;
- write databases or mutate local/remote services;
- mutate Git index, worktree, refs, remotes, submodules, stash, worktrees, or configuration;
- implement a fix, start another workflow, or claim a confirmation gate passed.

When side effects are uncertain, inspect source directly or report the limitation. The read-only boundary is a semantic prompt contract, not a technical sandbox.

Exclude `.env`, credentials, tokens, cookies, private keys, credential stores, customer data, production exports, backups, unrelated private directories, and sensitive logs by default. If an explicitly named sensitive local scope is necessary, inspect the minimum, never reproduce secrets, and never transmit private source, customer data, or credentials externally. Return blocked when safe investigation is impossible.

完成时仅建议后续路径，never invoke another workflow. 不预加载目标、不写交接文件、不把含糊的继续当作授权。
