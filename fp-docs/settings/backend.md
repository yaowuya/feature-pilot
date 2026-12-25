# FeaturePilot Backend Settings

## Backend Framework and Source Locations

- Framework: N/A。仓库分发 FeaturePilot 的 Markdown 技能和命令，使用 PowerShell 校验插件。
- Source roots: `skills/`、`commands/` 和 `scripts/`。插件入口见 `.claude-plugin/plugin.json` 和 `.codex-plugin/plugin.json`。
- API/router locations: N/A。

## Code Standards

- Built-in preset: `none`
- Rule resources: `N/A`
- Applies to: `appRoot: .`，FeaturePilot 插件与 PowerShell 校验脚本。
- Project rule sources: `CLAUDE.md`（仓库 PR 与 CodeGraph 规则）、`AGENTS.md`（插件维护的技能和共享契约路由）。
- Confirmed overrides: `none`

## API / Service / Data Patterns

- N/A。

## Auth / Permissions / Isolation

- N/A。

## Jobs / Operations / Observability

- 本机运行时同步入口见 `.agents/skills/sync-plugin-runtimes/SKILL.md`。

## Backend Validation Expectations

- 插件校验命令为 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/validate-plugin.ps1`。

## Unknowns

- 暂无已记录的技术规范未知项。
