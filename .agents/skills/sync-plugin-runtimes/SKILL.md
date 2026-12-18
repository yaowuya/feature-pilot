---
name: sync-plugin-runtimes
description: Use when the current FeaturePilot repository must be synchronized to its locally installed Claude Code, Codex, Cursor, Antigravity, and DeepSeek Harness plugin runtimes, including unchanged-version cache refresh or installation verification.
---

# Sync Plugin Runtimes

## Overview

这是当前仓库专用的本地同步流程，不是 FeaturePilot 插件能力。Cursor 单端模式委托给仓库 `scripts/install-cursor-plugin.ps1`，Antigravity 单端模式委托给仓库 `scripts/install-antigravity-plugin.ps1`，两者均不依赖其他端安装。唯一执行入口是 `scripts/sync-plugin-runtimes.ps1`；它根据本机 marketplace 与安装元数据识别目标，同步 Codex 插件源，把 `skills/` 同步到 DeepSeek Harness 用户技能根，并验证 Claude Code、Codex 的实际 cache 与 DSH `~/.dsh/skills`（或 `$DSH_HOME/skills`）的一致性。

## When to use

在用户要求“把当前插件同步/更新到 Codex、Claude Code、Cursor、Antigravity 或 DeepSeek Harness”、检查各端安装是否与当前源码一致，或遇到 same-version 更新显示 latest 但 cache 仍旧时使用。

不要用于发布远程 marketplace、修改版本号或同步其他仓库。

## Execute

从仓库根目录运行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\.agents\skills\sync-plugin-runtimes\scripts\sync-plugin-runtimes.ps1
```

用户只要求更新 Claude Code 时，必须使用单端模式，不读取或改动其它运行时的安装目标：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\.agents\skills\sync-plugin-runtimes\scripts\sync-plugin-runtimes.ps1 -ClaudeOnly
```

`-ClaudeOnly -VerifyOnly` 只验证仓库与 Claude cache；不要求 Codex/DSH 已安装。不传单端开关时执行原有三端流程，不隐式安装 Cursor。

用户只要求安装/更新 Cursor 时使用：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\.agents\skills\sync-plugin-runtimes\scripts\sync-plugin-runtimes.ps1 -CursorOnly
```

`-CursorOnly`、`-AntigravityOnly` 与 `-ClaudeOnly` 互斥。Cursor 模式支持 `-CursorHome <path>`（默认 `~/.cursor`）和 `-VerifyOnly`，直接委托独立安装器，仅校验 Cursor 包及目标；不运行依赖其他端的流程。仓库整体校验另行运行 `scripts/validate-plugin.ps1`。只修改 `<CursorHome>/plugins/local/fp` 中受管理的文件，保留未知文件与其他插件，目标缺少本安装器标记或受管理文件被人工修改时停止。不得据此声称已安装 marketplace 版本；同名 marketplace 版本可能优先于本地副本。

用户只要求安装/更新 Antigravity 时使用：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\.agents\skills\sync-plugin-runtimes\scripts\sync-plugin-runtimes.ps1 -AntigravityOnly
```

Antigravity 模式支持 `-AntigravityHome <path>`（默认 `~/.gemini/config`）和 `-VerifyOnly`，直接委托独立安装器，仅校验 Antigravity 包（`.antigravity-plugin`、`skills`、`scripts`、`rules`、`assets`）及 `<AntigravityHome>/plugins/fp`，保留未知文件与其他插件，目标缺少本安装器标记或受管理文件被人工修改时停止。

只验证、不写入：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\.agents\skills\sync-plugin-runtimes\scripts\sync-plugin-runtimes.ps1 -VerifyOnly
```

用户明确要求同步时，直接执行正常模式；不增加第二次业务确认。运行环境要求批准用户目录写入时，按工具权限流程申请。若 target identity 不唯一或不匹配，必须停止，不能猜测。

## Required behavior（默认三端与 ClaudeOnly）

- 先运行仓库插件校验，再读取两个插件清单；Claude 与 Codex 的插件名和基础版本必须一致。
- 从 marketplace 配置、Claude 安装元数据和 Codex cache 约定解析路径；禁止写死用户名、仓库绝对路径或按目录时间猜目标。
- 同步 Codex 源时排除 `.agents`、`.claude`、`.git` 和 `.worktrees`。不得把本项目 Skill 复制进插件源。
- Claude `plugin update` 后比较 SHA-256；same-version cache 不一致时，使用原 scope 执行 uninstall/install。
- Codex 只替换已验证插件源中由当前源码拥有的顶层条目，然后执行 remove/add 刷新 cache；不清理未被配置引用的目录。
- update/install 命令成功不是完成证据。源码、Codex 源、Codex cache、Claude cache 的核心文件哈希必须一致；`~/.dsh/skills`（或 `$DSH_HOME/skills`）中的 `fp-*` 与 `_shared/` 必须与仓库 `skills/` 逐文件哈希一致。
- DSH 目标从 `$DSH_HOME` 或 `~/.dsh` 解析，只替换该根下本仓库拥有的顶层条目（`fp-*` 与 `_shared`），不得清理或改写其他用户技能。
- 输出插件版本、解析出的路径和验证结论；最后提示重启 Claude Code，并在 Codex 中创建 new task 以加载最新 Skill；DSH 由 Chokidar 监听用户技能根，新会话即自动加载，无需重启。

## Completion contract

Antigravity 单端以 `.antigravity-plugin/`、`skills/`、`scripts/`、`rules/`、`assets/` 与 `<AntigravityHome>/plugins/fp` 受管理文件的 SHA-256 一致为完成条件。`-VerifyOnly` 不写入任何文件或目录。安装成功后建议运行 `agy plugin list --json` / `agy plugin validate` 核对；文件校验通过不能代替 Antigravity 中的加载实测。

Cursor 单端以 `.cursor-plugin/`、`skills/`、`scripts/`、`adapters/cursor/` 与本地副本受管理文件的 SHA-256 一致为完成条件。`-VerifyOnly` 不写入任何文件或目录。安装成功后提示 Restart / Developer: Reload Window，并在 Customize 检查实际来源；组织可能禁用本地插件导入。文件校验通过不能代替 Cursor IDE/CLI 中的加载实测。


`-ClaudeOnly` 的完成条件只包含仓库/Claude 插件验证、原安装 scope 的 enabled 状态，以及两个清单、commands、skills、scripts 与实际 Claude cache 的逐文件 SHA-256 一致；不声称其它端已更新。脚本与测试等运行依赖也必须比对，不能仅核对 skills 文本。完成后只提示重启 Claude Code。

默认三端模式只有以下条件全部满足才能报告完成：

1. 仓库验证和 Claude 插件验证通过。
2. `.claude-plugin/plugin.json`、`.codex-plugin/plugin.json`、`commands/`、`skills/`、`scripts/` 的 SHA-256 在四个位置完全一致。
3. 仓库 `skills/` 与 DSH 技能根 `~/.dsh/skills`（或 `$DSH_HOME/skills`）中本仓库拥有的 `fp-*`、`_shared/` 逐文件 SHA-256 一致。
4. 两端安装状态为 enabled，且 cache 路径来自当前配置和安装元数据。
5. 没有向 Codex 插件源复制 `.agents/`、`.claude/` 或 `.git/`；没有向 DSH 技能根复制 `commands/`、`.agents/`、`.claude/` 或 `.git/`。

## Common failures

| Symptom | Action |
| --- | --- |
| 同版本 update 显示 latest，但哈希不同 | 不提升版本；按脚本执行同版本重装 |
| marketplace 有多个同名候选 | 停止并报告候选，不选择最新目录 |
| 目标 manifest 与当前插件名不一致 | 停止，不覆盖或删除目标 |
| `-VerifyOnly` 发现任一哈希差异 | 报告具体差异，不声称已同步 |
| DSH 技能根 `~/.dsh/skills` 不存在或缺失 `fp-*` | 正常模式会创建并同步；`-VerifyOnly` 报告未安装/差异，不自动写入 |
| DSH 技能根出现非本仓库顶层条目 | 只校验并替换 `fp-*` 与 `_shared`，报告其他条目但不删除 |
| CLI 提示需要重启 | 完成校验后明确提示 restart/new task；DSH 无需重启 |
