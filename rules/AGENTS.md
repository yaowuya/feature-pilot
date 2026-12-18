# FeaturePilot in Antigravity

仅在使用 FeaturePilot 的 `fp-*` skill 时应用以下加载与运行时适配规则；其他工作不进入 FeaturePilot 流程。

## 1. 原生 Skill 与短名称映射

- Antigravity 原生加载 `skills/fp-*/SKILL.md`；用户入口为 `/fp-start`、`/fp-quick`、`/fp-init` 等短名称或自然语言点名。
- 共享契约中的 `fp:fp-*` 是跨运行时工作流标识，在 Antigravity 中映射为短名称 `fp-*`。Antigravity 不提供 Claude Code 的 `Skill` tool，也不加载 `commands/` 目录。

## 2. 插件根目录与 `${CLAUDE_PLUGIN_ROOT}` 解析

- 从当前已加载 skill 的 `skills/<skill-name>/SKILL.md` 来源路径向上两级确定插件根目录，或从本规则文件 `rules/AGENTS.md` 向上一级确定插件根目录。
- `${CLAUDE_PLUGIN_ROOT}` 是共享文档中的逻辑路径别名，映射到上述已确认的插件根目录；Antigravity 不会在 Markdown 正文中替换该变量（`PLUGIN_ROOT` 仅用于 hooks/MCP 进程环境）。调用 `read_file` 或 `run_command` 前必须先解析成实际插件根目录路径。
- 禁止在目标项目仓库中搜索 `skills/**` 来替代插件资源；任一锚定资源缺失或不可读时，报告不完整安装并停止。

## 3. 大文件 Skill 完整读取规则（>24,000 字节上限）

- Antigravity 原生注入 skill 正文时仅加载前 `24,000` 字节；中文为主且篇幅较大的 skill（如 `fp-execute-sdd`、`fp-final-review`、`fp-brainstorm`、`fp-init`、`fp-coverage`）会被截断。
- 激活任意 `fp-*` skill 后，若发现注入正文被截断、或当前 skill 属于上述大文件、或通过 `read_file` 加载子 skill 时遇到 `46,080` 字节 / `800` 行单次读取上限，必须使用 `read_file`（必要时配合 `StartLine`/`EndLine` 或 `ByteOffset` 分段）从已确认插件根目录读完 `skills/<skill-name>/SKILL.md` 全文，再执行后续步骤与阶段门禁。

## 4. 子 Skill、子代理与宿主工具映射

- **子 Skill 加载**：当流程要求加载 `fp-explore`、`fp-propose`、`fp-brainstorm`、`fp-plan`、`fp-plan-backend`、`fp-plan-frontend`、`fp-execute`、`fp-execute-sdd`、`fp-quick`、`fp-prototype-init`、`fp-db-adapter`、`fp-design-review`、`fp-final-review`、`fp-eli5` 等子 skill 时，从同一已确认插件根目录完整读取 `skills/<skill-name>/SKILL.md` 并严格执行。
- **子代理调度**：`fp-execute-sdd`、`fp-final-review`、`fp-module-review` 等需要独立 subagent 时，使用 Antigravity 的 `define_subagent` / `invoke_subagent` / `send_message`（而非 Claude Code `Agent` tool 或 Codex `spawn_agent`），并把已解析的插件契约绝对路径传给子代理自行读取。
- **用户确认与提问**：结构化多选决策优先使用 `ask_question`，自由输入或文本确认直接在对话中清晰提问；子代理消息与工具输出不得视为用户确认。
- **Browser / UI 与 E2E 验证**：遵循 `skills/_shared/ui-e2e-contract.md`。当项目无可用测试 runner 且进入真浏览器能力选择时，可将 Antigravity 内置 `browser` 子代理与本地 Playwright/浏览器扩展并列纳入选择，但不得绕过 `BROWSER_CAPABILITY_GATE`、零 Mock 规则及登录/支付/CAPTCHA 人工边界。
- **图解与产物目录分离**：`fp-eli5` 默认使用 Markdown 直接图解，仅在用户明确要求网页图解时才使用独立 HTML artifact 能力。FeaturePilot 项目文档与变更产物必须写入目标仓库 `<project-root>/fp-docs/...`，不得写入 Antigravity 内部 `brain/<conversation-id>` 目录（`fp-eli5` 临时网页图解或浏览器截图/上传暂存除外）。

加载后严格遵循 `skills/_shared/workspace-rules.md` 与当前 skill 的全部门禁；本规则只负责 Antigravity 适配，不改变工作流本身。
