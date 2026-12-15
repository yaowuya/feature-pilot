---
description: 预演、执行或恢复本地 Git 分支合并，支持按顺序合入版本分支和个人分支
---

读取并严格执行 `${CLAUDE_PLUGIN_ROOT}/skills/fp-merge/SKILL.md`，将「$ARGUMENTS」作为本轮输入。

Gate checksum：

- 核对方向与执行终点。只预演不写原仓库。不提交时保留待检查现场，不移动目标引用。
- 恢复先核对现场。每段核验后才交接本地实际结果。本地合并不授权推送或平台合并。
