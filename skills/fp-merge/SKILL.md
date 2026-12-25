---
name: fp-merge
description: Use when a user asks to preview, perform or resume a local Git branch merge, resolve merge conflicts, or sync a personal branch after integrating version branches（分支合并、跨版本合入、连续合并、解决合并冲突）。
---

# 本地分支合并

默认三步：核对分支和工作区，更新本地源分支，合入目标。有冲突就在同一次合并中解决并完成。普通提交和平台 PR/MR 归 `fp-commit`，整分支终审归 `fp-final-review`。

## FeaturePilot workspace and information layer

插件资源锚定、`${CLAUDE_PLUGIN_ROOT}` 路径映射、共享 `fp.mjs` 脚本与缺失即停止规则见 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md`；不要在消费者项目中搜索 `skills/**`。解源码冲突前读 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/engineering-quality.md`、涉及端已登记规则与 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/ub-mode.md` Implementation 分支；另有 UI 要求时再读 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/ui-e2e-contract.md`；已有 `.codegraph/` 时遵循 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/codegraph.md`（写后 `dirty-after-write` + 返回前一次 `post-write-sync`）。

## 确定性脚本（优先执行）

```text
node "<plugin-root>/skills/_shared/scripts/fp.mjs" git merge-preflight --source <src> --target <tgt> [--remote <name>]
node "<plugin-root>/skills/_shared/scripts/fp.mjs" git merge-preview --source <src> --target <tgt> [--simulate]
node "<plugin-root>/skills/_shared/scripts/fp.mjs" git verify-fetch-head --branch <src>
node "<plugin-root>/skills/_shared/scripts/fp.mjs" git merge-state [--expected-t <T>] [--expected-s <S>]
```

上述只读脚本封装分支/worktree/忽略覆盖/`mergeOptions`/`FETCH_HEAD` 单行核验与隔离副本模拟（无 `node` 时手工运行对应只读 `git` 命令）。

## 1. 分流与授权

接受自然语言或 `源 → 目标 [→ 下一目标]`。简述方向、停止位置和结束分支，仅问缺失或冲突项。校验分支名后独立传参，用完整 ref 核对本地与远端引用；`T` 为合入前目标 SHA，`S` 为固定本地源 SHA。

- **只预演**走第 2 节；**恢复同一次合并**或已有合并待解走第 5 节；其余走第 3 节。
- **新合并默认取远端最新源**：合入具名分支的明确请求即授权定向抓取源分支，并在安全时更新同名本地源，不再询问用本地还是远端。
- **不提交、让我先检查**不移动目标引用（允许准备合并时保留待提交现场）；只解冲突则核对索引后即停。两者都不提交、不切下一分支；同时仅授权快进时先澄清（`--no-commit` 挡不住快进）。
- **连续合并**如 `release/old → release/next → dev/topic`，后段 `S` 用上段核实后的实际结果，不换远端同名提交；中断保留已完成段。
- 本地合并不自动推送、不建/合 PR/MR、不部署、不启用 `fp-commit auto`。

## 2. 只预演

原仓库零写入（用 `git --no-optional-locks status` 等只读命令），不切分支、不 fetch、不更新索引/引用/对象/缓存，未提交内容不参与模拟。需要刷新、写树或模拟多段时，仅在获准的独立对象库临时副本（`--no-local --no-checkout`，不用共享对象 worktree）运行 `fp.mjs git merge-preview --source <src> --target <tgt> --simulate`。仅授权快进遇分叉即停止依赖段；分叉需双亲提交时在副本运行 `git merge-tree --write-tree --name-only --no-messages T S`（退出 0 取模拟树，1 报冲突并停）；仅下一段需要时在副本用 `git commit-tree <tree> -p T -p S -m preview` 构造模拟提交并标为模拟。

## 3. 执行每一段

1. **核对源与目标**：运行 `fp.mjs git merge-preflight --source <src> --target <tgt>`，核对两不同本地分支、`git worktree list`、脏工作区/游离 HEAD/进行中操作、`git ls-files --others --ignored --exclude-standard -z` 与 `branch.<分支>.mergeOptions`（禁 `--squash`、`--allow-unrelated-histories`、跳过钩子）；遇阻即停，不自动 stash/清理/重置。切换用 `git checkout --no-guess --no-overwrite-ignore <短名> --` 并核对分支名与 SHA。每次写入前复核现场并满足项目强制检查与入库限制。
2. **先更新本地源分支**：
   - 连续合并后段用上段实际 SHA；明确只用本地时不 fetch（未指定远端的 `refs/heads/<源分支>` 同），直接固定本地 `S`。
   - 其余按序择远端：用户明确指定的远端 → 源分支的同名上游（`branch.<源>.remote` + `branch.<源>.merge == refs/heads/<源分支>`）→ 唯一配置的远端；无法唯一确定时仅问缺失项，不猜 `origin`。
   - 核实抓取地址后执行 `git fetch --no-tags --no-recurse-submodules --refmap= <远端> refs/heads/<源分支>`，立即运行 `fp.mjs git verify-fetch-head --branch <源分支>`（核查 `git rev-parse --git-path FETCH_HEAD` 必须只有一条记录、第二个 Tab 字段为空、描述以 `branch '<源分支>' of ` 开头，且 `git rev-parse --verify 'FETCH_HEAD^{commit}'` 确认与记录的 SHA 一致，固定为 `R`）。失败或不符即停，不回退到本地分支或缓存。
   - 本地源等于 `R` 不写入；本地领先或分叉即停并说明；仅当本地源落后为 `R` 祖先时切至本地源执行 `git merge --ff-only --no-autostash --no-overwrite-ignore R`，核实本地源等于 `R` 且工作区干净，固定为 `S`。
3. **合入目标**：
   - 切至目标分支（要求最新源不授权更新目标上游；另获准才按上步仅快进更新，保留 `S`），固定目标 `T`。
   - 核对项目明文强制检查与入库限制；确会新建提交且可能命中 `fp-commit` 数据库审计（Django 模型/迁移/生效替换补丁）时走待提交路径核实；普通合并不主动跑应用测试、lint、E2E 或构建。
   - 默认执行一次 `git merge --no-edit --no-autostash --no-overwrite-ignore S`，由 Git 决定已包含、快进或新建合并提交；成功核对目标含 `T` 与 `S` 及父序；`HEAD=T` 且唯一 `MERGE_HEAD=S` 有未合并项的冲突转第 4 节；其余失败保留现场。

### 特殊执行终点

- 仅授权快进：`git merge --ff-only --no-autostash --no-overwrite-ignore S`（分叉即停）。
- 要求双亲、留待提交现场或双亲前须核对索引：`git merge --no-ff --no-commit --no-autostash --no-overwrite-ignore S`（已包含时不造空提交；交接 `fp-commit` 先核其本地前提）。

## 4. 冲突、验证和本地提交

**普通合并有冲突时，解决后完成同一次合并。** 依据 `git ls-files -u`、共同祖先与双方提交逐处解决并精确暂存，不全仓选 ours/theirs、不借机重构；业务规则互斥或扩范围时保留现场询问用户。构建产物遵守入库规则；迁移与专属补丁保留已执行历史。

运行 `fp.mjs git merge-state --expected-t <T> --expected-s <S>` 核实 `HEAD=T`、唯一 `MERGE_HEAD=S`、未合并项为空且 `git diff --cached --check` 通过。只解冲突或不提交时在此停。普通收尾用 `git commit --no-edit`（不跳过钩子）；命中提交审计或项目要求交接时调用 `${CLAUDE_PLUGIN_ROOT}/skills/fp-commit/SKILL.md` 的 `caller: fp-merge`，交付仓库、目标、`T`、`S`、批准范围、`git write-tree` 暂存树与验证证据。新合并提交第一父为 `T`，第二父为 `S` 且仅此二父，先审暂存的须与已审暂存树一致，核实实际结果后再进下一段。

## 5. 恢复与报告

运行 `fp.mjs git merge-state --expected-t <T> --expected-s <S>` 核实仓库、目标、`T`/`S`、`HEAD`、`MERGE_HEAD`、索引与用户新增改动；沿用已固定的 `S`，不重新抓取或重合并。有 `git ls-files -u` 未解项回第 4 节，已解则复核差异按原授权验证/提交/暂停；钩子改写时复核并重新验证；无合并现场则核验实际结果后继续下一段，不重复提交。

每段一行汇报源更新、目标前后 SHA、实际结果与验证；成功留在最后目标分支。不把预演、待提交、未验证或阻塞写成成功，不回滚、不推送。
