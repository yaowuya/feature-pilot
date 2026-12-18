---
description: 提交代码：审查并提交当前代码；显式 auto 按用户选定的合并目标创建 PR/MR，不自动合并
---

读取并严格执行 `${CLAUDE_PLUGIN_ROOT}/skills/fp-commit/SKILL.md`，将「$ARGUMENTS」作为本轮输入；该 skill 与共享 workspace contract 是完整事实源。

Gate checksum：

- 代码规范未初始化时停止，转 `/fp-init`；审查缺陷须修复并验证后才提交。
- 暂存的 Django 模型变更或新增 migration 触发双库审计。合并交接还核对生效的数据库替换补丁修改和删除。适配实施须确认完整方案。
- `fp-merge` 仅交接已授权的本地双亲提交，核对合并现场和最终暂存树。
- GitLab 已选 MR：先查同源开放 MR；无则首次推送默认带 `merge_request.create` 和 `merge_request.target`，不依赖 API。无法确认或失败再询问用户。
- `auto` 仅在用户本轮显式选择时启用，创建 PR/MR 后停止，不执行最终合并。
