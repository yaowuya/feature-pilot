---
name: fp-merge
description: Use when a user asks to preview, perform or resume a local Git branch merge, resolve merge conflicts, or sync a personal branch after integrating version branches（分支合并、跨版本合入、连续合并、解决合并冲突）。
---

# 本地分支合并

默认三步：核对分支和工作区，更新本地源分支，合入目标。有冲突就在同一次合并中解决并完成。普通提交和平台 PR/MR 归 `fp-commit`，整分支终审归 `fp-final-review`。

## FeaturePilot workspace and information layer

先读 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md`，遵循插件资源锚定、宿主映射、缺失即停止和项目 `fp-docs/manifest.md` 优先的按需读取规则。不要在消费者项目中搜索 `skills/**`。

解决源码冲突前读 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/engineering-quality.md`、涉及端已登记规则和 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/ub-mode.md` 的 Implementation 分支。只有另有 UI 验证要求时才加载 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/ui-e2e-contract.md`。源码定位或已有图的写后处理遵循 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/codegraph.md`。切换或合入改变源码后按 `dirty-after-write` 停查旧图，已有图在写后返回前做一次 `post-write-sync`，与子流程去重。

## 1. 分流与授权

接受自然语言或 `源 → 目标 [→ 下一目标]`。简述方向、停止位置和结束分支，仅问缺失或冲突项。校验分支名后作为独立参数传递，用完整 ref 核对本地分支与远端跟踪引用。`T` 是合入前目标 SHA，`S` 是合入时固定的本地源 SHA。替换命令占位符后再执行。

- **只预演**只走第 2 节。**恢复同一次合并**或已有合并待解时先走第 5 节。其他明确的本地合并走第 3 节。
- **新合并默认取远端最新源**。合入具名分支的明确请求即授权定向抓取源分支，并在安全时更新同名本地源。不再询问用本地还是远端；宿主权限照常。
- **不提交、让我先检查**不移动目标引用；允许准备合并时保留待提交现场。只解冲突时，解决并核对索引后即停。两者都不提交、不切下一分支。如果同时仅允许快进，先澄清；`--no-commit` 单独使用挡不住快进。
- **连续合并**如 `release/old → release/next → dev/topic`，第二段的 `S` 用第一段核实后的实际结果，不换成远端同名提交。中断时保留已完成段。
- 本地合并不自动推送，不创建或合并 PR/MR、不部署、不启用 `fp-commit auto`。

## 2. 只预演

原仓库零写入。必要时用 `git --no-optional-locks status`，只读核对现有提交关系，不切分支、不 fetch、不更新索引、引用、对象或派生缓存。禁用按需拉取缺失对象。未提交内容不参与模拟，缓存不能证明远端最新。

需要刷新、写树或模拟多段时，仅在获准的临时副本内操作。使用独立对象库（例如本地克隆加 `--no-local --no-checkout`），不用共享对象的 worktree。核对副本包含指定本地提交，远端访问另核权限和来源。缺少授权、对象或工具时只报告能证明的关系，标明未验证项。

按第 3 节计算预期本地源更新和合入点，不执行真实合并。仅授权快进却遇到分叉、停止位置不兼容或结果不确定时，停止依赖段。已包含传 `T`，按 Git 配置可快进时传 `S`。分叉需双亲提交时在副本运行 `git merge-tree --write-tree --name-only --no-messages T S`；退出 0 取模拟树，1 报告冲突并停，其他错误报告限制。若本可快进但需双亲，取 `S` 的树。仅下一段需要此结果时在副本用 `git commit-tree <tree> -p T -p S -m preview` 构造模拟提交，明确标为模拟。

## 3. 执行每一段

1. **核对源与目标**。确认两个不同的本地分支及其完整引用。用 `git status --short --branch --untracked-files=all`、索引和工作区差异、`git worktree list` 核对现场。遇到脏工作区、游离 HEAD、分支被其他 worktree 占用或其他操作正在进行就停，不自动 stash、清理或重置。切换或合入前用 `git ls-files --others --ignored --exclude-standard -z` 核对未跟踪或忽略文件的覆盖风险，含文件与目录冲突。检查 `branch.<分支>.mergeOptions`；遇到 `--squash`、`--allow-unrelated-histories`、跳过钩子或与授权冲突的选项就停，不修改配置。需要切换时用 `git checkout --no-guess --no-overwrite-ignore <短名> --`，核对完整分支名和 SHA。每次写入前复核分支、提交和工作区；变化时重做本段预检。更新源或合入目标前，满足适用的项目强制检查和入库限制。
2. **先更新本地源分支**：
   - 连续合并后段用上段实际 SHA，不刷新。其他段明确只用本地时不 fetch；未指定远端的显式 `refs/heads/<源分支>` 同样用本地。两种情况直接固定本地 `S`。
   - 其余按顺序选择：用户明确指定的远端（含无歧义的远端限定分支名）、源分支的同名上游（`branch.<源>.remote` 指向已配置远端且 `branch.<源>.merge` 唯一等于 `refs/heads/<源分支>`）、唯一配置的远端。无法唯一确定时只问缺失项，不猜 `origin` 或轮询其他远端。
   - 核实实际抓取地址，执行 `git fetch --no-tags --no-recurse-submodules --refmap= <远端> refs/heads/<源分支>`，不指定写入引用。成功后立即读取 `git rev-parse --git-path FETCH_HEAD` 指向的文件：必须只有一条记录，第二个 Tab 字段为空，描述以 `branch '<源分支>' of ` 开头。用 `git rev-parse --verify 'FETCH_HEAD^{commit}'` 确认与记录的 SHA 一致，再固定为 `R`。抓取失败或分支不符就停，不回退到本地分支或缓存，不把相似分支或标签当成源。
   - 本地源已等于 `R` 时不写入。本地领先或分叉时停止并说明，不覆盖独有提交。仅当本地源是 `R` 的祖先且落后时，切到本地源，执行 `git merge --ff-only --no-autostash --no-overwrite-ignore R`；核实本地源等于 `R` 且工作区干净。用这个核实后的本地源提交作为 `S`，不再抓取。
3. **合入目标**：
   - 切到目标分支。要求最新源不授权更新目标上游；另获准时，单独按上一步精确抓取并固定上游，用下列仅快进命令更新落后的目标，保留 `S`。本地领先不回退，上游分叉或要求暂停时不移动目标。用完成可选更新后的目标提交作为 `T`，再复核 `T` 和 `S`。
   - 核对项目明文强制检查和来向内容的入库限制。禁止带入的产物不能靠快进绕过。确会新建提交且可能命中 `fp-commit` 的数据库审计（Django 模型、迁移或生效的专属替换补丁）时，走下列待提交路径核实。只运行适用的强制检查或用户另行要求的验证；普通合并不主动跑应用测试、lint、E2E 或构建。
   - 默认只执行一次 `git merge --no-edit --no-autostash --no-overwrite-ignore S`，由 Git 决定已包含、快进或新建合并提交。钩子按项目配置运行。成功就核对目标包含 `T` 和 `S`、工作区无意外变化且没有 `MERGE_HEAD`；新建提交时核对父序。匹配 `HEAD=T`、唯一 `MERGE_HEAD=S` 且有未合并项的冲突转第 4 节；其他失败保留现场并说明，不擅自重试。

### 特殊执行终点

- 明确只允许快进时用 `git merge --ff-only --no-autostash --no-overwrite-ignore S`。`S` 已包含则保持 `T`，正常快进后核对目标为 `S`，分叉则停。
- 明确要求双亲、要留待提交现场，或适用的检查必须在双亲提交前核对索引时，用 `git merge --no-ff --no-commit --no-autostash --no-overwrite-ignore S`。门禁要求待审时，先确认本来就需要创建双亲，不为了审查把普通快进改成双亲。需要交接 `fp-commit` 的合并应先核对其本地前提。准备后核实 `HEAD=T` 与唯一 `MERGE_HEAD=S`；已包含时不造空合并提交。按第 4 节处理，未授权提交则保留现场。

## 4. 冲突、验证和本地提交

**普通合并有冲突时，解决后完成同一次合并。** 依据 `git ls-files -u`、共同祖先、双方提交和实际索引逐处处理，精确暂存解决的路径。保留两边有效行为和消费者，不全仓选 ours/theirs，不借机重构。业务规则互斥、无法证明正确取舍或需扩大范围时保留现场，只请用户决定该点。

- 涉及构建产物时遵守实际入库与发布规则；规则冲突或不明时停止，不擅自删除、重建或提交。涉及迁移和专属补丁时保留已执行历史，核对实际加载路径和生效映射。
- 核实 `HEAD=T`、唯一 `MERGE_HEAD=S`、未合并项为空和暂存范围，执行 `git diff --cached --check`。发现冲突标记、遗漏或无关改动先处理，不跳过强制检查。明确只解冲突或不提交时在这里停，不移动目标。
- 普通收尾用 `git commit --no-edit` 完成本次合并，保留正常 Git 钩子。项目要求手动合并提交前运行的钩子和门禁照常执行；失败时停。只有命中提交审计或项目明确要求交接时，才调用 `${CLAUDE_PLUGIN_ROOT}/skills/fp-commit/SKILL.md` 的 `caller: fp-merge`，交付仓库、目标、`T`、`S`、批准范围、暂存树和验证证据。由它核对 `git write-tree`、执行必要审计并提交，不再重复合并。
- 新的合并提交第一父为 `T`，第二父为 `S`，仅允许这两个父。先在暂存现场审查的，提交树还须等于最终已审暂存树。每段核对实际结果、工作区及强制门禁后才进入下一段。

## 5. 恢复与报告

先核实同一仓库、目标分支、已确认的 `T` 和 `S`、`HEAD`、`MERGE_HEAD`、索引及用户新增改动。现场不符或无法证明归属就停。恢复时沿用已固定的 `S`，不重新抓取、切换或发起合并。

- `HEAD=T` 且唯一 `MERGE_HEAD=S` 时，用 `git ls-files -u` 分流。有未解项回第 4 节解决，已解则复核暂存与未暂存差异，按原授权验证、提交或暂停。
- 钩子失败先查原因，不跳过钩子。工作区或索引被改写时复核差异，仅重新暂存已批准路径，重新验证必须项并重做受影响审计后再试。
- 已无合并现场时，核验本段实际结果，必要时比对父序、已审树或快进终点。确认完成才续下一段，不重复提交。

正常每段一行，报告源是否更新、目标前后 SHA、结果和验证。成功留在最后目标分支。不把预演、待提交、未验证或阻塞写成成功。保留无关改动及已完成的更新，不擅自回滚，不推送。
