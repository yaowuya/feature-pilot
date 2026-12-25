# FeaturePilot Shared Workspace Contract

Read this file once per FeaturePilot workflow. Reuse it when later `fp-*` skills reference it; do not reload it in the same workflow.

## Plugin resource anchoring

If any anchored plugin resource is missing or unreadable, stop, report the exact resource and an incomplete FeaturePilot installation/cache, and never search the consumer repository for `skills/**` or continue without it.
下文以 `${CLAUDE_PLUGIN_ROOT}/...` 表示 Claude Code 安装后的插件资源。在 Codex/Markdown 中，从 available-skill 元数据提供的当前技能入口映射同一个 `skills/...` 插件相对路径。各运行时都不得在消费者项目中搜索插件文件。在 DeepSeek Harness 中，`${CLAUDE_PLUGIN_ROOT}/skills` 映射到当前 skill 的 base directory 的父目录，`_shared/` 与各 `fp-*` skill 目录同级。

### Cursor loading adapter

- Cursor 从原生 `skills/` 加载同一套 `SKILL.md`；共享指令中的 `fp:fp-*` 映射为 Cursor 的短名称 `fp-*`。优先使用确实可调用的运行时原生技能机制；不要求 Claude Code 的 `Skill` tool 或 command。
- 插件根来自 Cursor 提供的当前已安装 `skills/fp-*/SKILL.md` 入口，或已加载的 `adapters/cursor/rules/featurepilot.mdc` 来源路径。首次可相对当前 skill 目录读取 `../_shared/workspace-rules.md`。`${CLAUDE_PLUGIN_ROOT}` 在这里是该已确认根目录的逻辑别名，不是 Cursor 对 Markdown 环境变量替换的保证；传给文件或 shell 工具前必须解析成实际路径。
- 子 skill 的 `available skills` 元数据可以使用 `fp-*` 短名称。无原生加载工具时，从元数据入口或已经确认的同一插件根读取确切的 `skills/<skill-name>/SKILL.md` 全文；这属于文件读取 fallback，不声称已调用不存在的工具。缺少可信来源或目标资源时停止并报告不完整安装，禁止通过消费者项目搜索或猜测用户目录来补齐。

### Antigravity loading adapter

- Antigravity 从原生 `skills/` 加载同一套 `SKILL.md`；共享指令中的 `fp:fp-*` 映射为短名称 `fp-*`。Antigravity 不提供 Claude Code 的 `Skill` tool，也不加载 `commands/`。
- 插件根来自 Antigravity 提供的已安装 `skills/fp-*/SKILL.md` 入口（向上两级）或已加载的 `rules/AGENTS.md` 来源路径（向上一级）。`${CLAUDE_PLUGIN_ROOT}` 在这里是该已确认根目录的逻辑别名，Antigravity 不会在 Markdown 正文中展开它；传给 `read_file` 或 `run_command` 前必须先解析成实际路径。
- Antigravity 注入 skill 正文时仅加载前 `24,000` 字节；当任一 `fp-*` skill 被截断或正文超过该上限（如 `fp-execute-sdd`、`fp-final-review`、`fp-brainstorm`、`fp-init`、`fp-coverage`）时，必须先用 `read_file`（超长时分段读取）从同一已确认插件根读完 `skills/<skill-name>/SKILL.md` 全文再继续。
- 子 skill 从同一已确认插件根直接读取 `skills/<skill-name>/SKILL.md` 全文执行；需要独立 subagent 时映射为 Antigravity 原生 `define_subagent` / `invoke_subagent` / `send_message`；禁止在消费者项目中搜索 `skills/**`，资源缺失时停止并报告不完整安装。

### fp-explore loader

`fp-prd`、`fp-start` 和 `fp-quick` 用运行时原生技能机制把各自的结构化块传给 `fp:fp-explore`。优先使用可调用的 `Skill` tool（Cursor/Antigravity 用短名）。不可用时按 `available skills` 元数据或 Cursor/Antigravity 已确认的插件根，从已安装的 FeaturePilot 分发目录读取 `skills/fp-explore/SKILL.md` 全文。只有两种机制都无法解析或读取入口时才报告安装问题并停止。不得搜索消费者项目。已加载的规则在同一上下文复用，每次按新块校验和分流，所需资源缺失按上方锚定规则停止。

### Shared deterministic scripts (`fp.mjs`)

确定性的结构解析、门禁核验、指纹/哈希、Git 预检、终审状态机、原型与覆盖率解析统一收口于零依赖 Node.js CLI：`node "<resolved-plugin-root>/skills/_shared/scripts/fp.mjs" <domain> <command> [flags]`（逻辑路径为 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/scripts/fp.mjs`，调用前按上方锚定规则解析真实插件根；非 Claude Code 运行时不得传入未展开的 `${CLAUDE_PLUGIN_ROOT}`）。

- **默认只读**：所有探测/校验子命令不写入任何文件或 Git 状态；显式写操作子命令（如 `artifact sync-overview`、`workspace freshness-update`、`prototype hash-manifest`、`prototype gitignore-guard`）必须传入 `--apply`，且只能在对应用户授权门禁通过后调用。
- **JSON 与退出码**：标准输出固定为 `{ ok, status, summary, data, errors, warnings }`；`0` = 通过，`2` = 门禁或结构校验未通过（按 `errors` 阻塞或修正），`1` = 参数或环境错误。
- **无 Node 降级**：若目标环境未安装 `node`（Node >= 18），**不得静默安装 Node.js**；记录一次回退原因并按 `skills/_shared/*.md` 中对应的规范手工核验，不阻塞 FeaturePilot 主流程。

## Root and read order

1. Treat the target repository root as the FeaturePilot project root. Look for `fp-docs/` only directly under that root; never inherit a parent workspace.
2. If `fp-docs/manifest.md` exists, read it first as an index.
3. Read only the smallest relevant manifest-listed settings/intel for the current phase. Never bulk-read settings, intel, historical changes, archive, or history.
4. For UI/frontend/prototype work, read relevant sections of `settings/frontend.md` and, when generating prototypes, `settings/prototype-style.md` if present.
5. For backend/API/data/security work, read relevant sections of `settings/backend.md` if present.

A `manifest-only workspace is valid`. Optional settings, `intel/project-facts.md`, `.freshness.json`, `intel/unknowns.md`, and `intel/decisions.md` may all be absent; record them as `N/A` and continue from current artifacts/source/config. Assemble `dynamic task context` from what exists instead of requiring a static handoff file.

## Process document language

- Write FeaturePilot-generated process-document prose in Chinese by default, including titles, explanations, decisions, requirements, task descriptions, acceptance text, review findings, and archive/history summaries.
- Language precedence is: current explicit user instruction, then an explicit target-project setting, then Chinese by default. A project setting never overrides the current user's explicit language request.
- Preserve necessary English for code, commands, file paths, package/class/function/variable names, API fields, protocol terms, standard technical terms, and schema headings or enum values that another contract requires to match exactly.

## Document-style on-demand route

仅在实际准备输出面向人阅读的叙述性文档或文字报告时，才按 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/document-style.md` 加载共享写作规则。适用写入门禁通过后、读取输出模板前加载；直接展示的文字报告在形成内容前加载。同一工作流已加载时复用，不重复读取。不在启动、意图判断、探索、访谈、只读检查或等待授权时预加载；无文档产出时不读取。已具备 JIT 加载的 PRD、proposal、design 和 review 保留原顺序，不另行提前加载。

## Evidence and precedence

- Generated intel is stale-prone navigation, never proof of current behavior. Revalidate exact files, contracts, commands, components, routes, permissions, and schemas from current source/config/command output.
- Current code and command output win for current-state facts. Approved PRD/proposal/design/tasks win for target-state requirements.
- Public skills must not hardcode customer vendors, component libraries/prefixes, design tokens, backend frameworks, API envelopes, or workflow policy. Put customer rules in target-project settings.

## Engineering quality route

技术设计、任务规划、代码实现/修复及设计或代码 review，必须先读取 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/engineering-quality.md`；它统一规定有意义的强制注释、Python/Django 条件细则、避免过度设计、有意简化记录和完成前检查，并通过“已登记技术栈规范”按相关 settings 消费内置规范及客户覆盖。独立子代理必须收到控制器解析后的契约路径并自行读取；不得只依赖会话继承。纯产品讨论和只读探索不触发此契约。

## ub-mode route

技术方案设计，以及对该设计的充分性检查，读取 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/ub-mode.md` 的 Design 分支。代码实现和代码修复读取同一文件的 Implementation 分支。独立 implementer、fixer 和 task reviewer 必须收到解析后的绝对路径并自行读取。提案、任务计划编排和只读探索不读本文件。

## Optional CodeGraph route

需要定位代码、符号、调用链、数据流、影响范围或相关源码候选时，按需读取 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/codegraph.md`。CodeGraph 只加速候选定位；不可用时继续现有搜索，不降低当前源码验证、读取预算、只读和授权边界。无需代码调查的阶段不得为了“预热”而加载、安装或构建代码图。

## Compatibility and ownership

- Missing `fp-docs/manifest.md` does not block normal workflows. Recommend `/fp-init`, continue from current code/settings when safe, and create only artifacts owned by the active phase.
- Only `fp-init` may create the main project `manifest.md`, `settings/`, or `intel/`; it owns full information-layer maintenance, and existing files require explicit approval. Narrow exception: an explicitly invoked `fp-commit` may edit only an existing, approved `settings/code-standards.md` already listed in the applicable app's `Project rule sources`; it cannot create that file or change registration, other settings, intel or the manifest. The `fp-prototype-init` exception below likewise does not grant general information-layer ownership.
- Prototype setup/consumption follows `${CLAUDE_PLUGIN_ROOT}/skills/_shared/prototype-contract.md`. `fp-prototype-init` owns approved project-level `fp-docs/prototype-bases/<app-id>/` source/Mock/build artifacts and may edit only the `Prototype Bases` section of an existing main manifest after its exact diff is approved. It must not create the main manifest or modify other sections/settings/intel. `fp-init` delegates base work to it; PRD writes its approved change-local `prototype/` only. Recorded commands are not execution permission; the global entry remains `fp-docs/manifest.md`.
- `intel/unknowns.md` and `intel/decisions.md` are human-owned and lazy. Other workflows keep ordinary unknowns/decisions change-local or ask the user; absence is never a blocker.
- `v2 never creates or refreshes legacy files`. For one release, manifest-listed `unknowns-and-decisions.md`, `refresh-policy.md`, `sdd-handoff.md`, and older generated intel have `legacy-information-layer-read-compatibility` as optional read-only hints only. They are not current proof or required inputs; no workflow, including `fp-init`, produces or refreshes them.
- Requirement/design/plan/execution phases may write only the active change under `fp-docs/changes/<slug>/` plus its execution state.
- Narrow prototype-gitignore-guard exception: fp-prototype-init, fp-prd and fp-archive may maintain only the approved managed block in `fp-docs/.gitignore` before prototype work. Preserve other rules; keep this control file versioned while prototype bases/change/archive assets remain local-only. This is not permission to alter the rest of the information layer or Git index without its own exact approval.
- Artifact layout is governed by the mandatory artifact-layout contract already loaded by the owning skill. Every PRD, proposal, design, and task-plan Producer or Consumer must follow it for canonical paths, semantic splitting, safety limits, manifests, ownership, overview rules, resolution, and historical structural-conflict rejection. There is no compatibility fallback.
- `.fp-execute/progress.md` is an append-only recovery/evidence log, not a second completion authority. The single checkbox in the resolved task-owner file is the planned completion state. On mismatch, inspect the owner file, git history, tests, and actual implementation, then reconcile checkbox and ledger before continuing; never declare completion from a ledger-only record or blindly re-execute it.
- `fp-archive` may only move the confirmed active change to `fp-docs/archive/` and update `fp-docs/history/history.md` after its confirmation gate.
