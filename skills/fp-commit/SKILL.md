---
name: fp-commit
description: 提交代码时必须加载 fp-commit。Use when the user says 提交代码, asks to review and commit current changes, or explicitly invokes fp-commit or fp-commit auto.
---

## FeaturePilot workspace and information layer

插件资源锚定、`${CLAUDE_PLUGIN_ROOT}` 路径映射、共享 `fp.mjs` 脚本与缺失即停止规则见 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md`；不要在消费者项目中搜索 `skills/**`。审查/修复前读 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/engineering-quality.md`（已登记 `Code Standards` 为唯一内置规范入口）；改代码前读 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/ub-mode.md` Implementation 分支；已有 `.codegraph/` 时遵循 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/codegraph.md`（`dirty-after-write`/`post-write-sync`，不建图）。

# FeaturePilot Commit

按“入口选择 → 规范门禁 → review、修复与验证 → 精确暂存与提交前数据库检查 → 已选 Git/PR 阶段”执行。本技能不冒充 `fp-final-review` 整分支归档终审。

## 确定性脚本（优先执行）

```text
node "<plugin-root>/skills/_shared/scripts/fp.mjs" git commit-preflight --mode local|push|pr [--target <branch>] [--remote <name>]
node "<plugin-root>/skills/_shared/scripts/fp.mjs" git db-audit-trigger
```

上述命令严格只读，一次返回仓库状态、分支、禁用暂存物、规范初始化状态、有效 `pushRemote`/唯一脱敏 push URL/平台/精确目标 ref，以及最终暂存的 Django 模型/迁移/补丁触发与生效钩子（无 `node` 时手工运行对应只读 `git` 命令）。

## 输入和授权

- **普通模式**为默认。仅本轮用户显式选择 `fp-commit auto` 或明确要求本技能的 `auto` 模式，才启用自动模式；不能从宿主权限的 Auto/Bypass、历史选择或配置推断。保留宿主审批和安全限制。
- **自动模式**预检通过后自行完成 review、修复、验证、commit、push 和 PR/MR 创建。PR/MR 目标是用户本轮选定的合并目标（非远端默认分支，未选定时只补问这一项）。创建 PR/MR 后停止，**不自动合并**，也不启用平台 auto-merge。遇阻塞即停并汇报已发生动作，不降级跳过门禁。
- 普通模式通过入口选择授权；选推送或 PR/MR 不等于开启 `auto`。用户说“只提交”“不推送”“不建 PR”时遵守更窄授权，不邀请扩大范围。

## 0. 入口一次性选择

若由 `fp-merge` 交接，先按“合并提交交接”核实真实授权再复用仅本地 commit 选择（仅有标记或 `MERGE_HEAD` 不能证明授权）。

先运行 `fp.mjs git commit-preflight --mode local` 只读核对仓库、分支、改动范围与候选配置（未核实值标待核实，不猜 `main`/`master`）。普通模式在 review、修复和任何 Git 写入前完成入口选择；本轮已明确的选项直接复用，不重复询问；其余集中在同一次原生问答（或一条消息完整选择表）一次收齐所有未明确的选项：

| 选项 | 本轮选择与条件 |
| --- | --- |
| 模式 | 普通（默认）或显式 `auto`，同时展示各自边界。 |
| 执行终点 | 仅本地 commit / commit + push / commit + push + PR/MR。选择批准对应阶段，范围限本轮确认改动。 |
| 推送目的地 | 选 push 时确认 remote、脱敏的实际 push URL、源分支和上游；目标固定同名 topic 分支。候选唯一也须展示，发现配置不等于远端授权。 |
| PR/MR 目标 | 选 PR/MR 时确认与推送目的地一致的仓库和目标分支；选定后再核实远端存在。 |
| 合并意向 | 选 PR/MR 时选择不合并（默认）或检查通过后申请最终合并；入口合并意向不等于最终合并授权。 |

- 仅本地提交时远端字段记为 N/A，不要求远端查询或 PR/MR 鉴权；未选 PR/MR 时目标和合并意向记为 N/A。仅有“提交代码”尚未选定执行终点，先展示选择而不是先 commit。
- 本轮显式选择 `auto` 时固定完整执行终点和“不合并”，仅在缺少合并目标时补问该项；目标冲突时停止。
- 入口选择仅授权所选阶段及目的地，未选阶段不执行。收齐后记录方案并执行，commit 后不再询问是否 push，push 后不再询问是否创建 PR/MR。目的地、源分支、目标分支或变更范围变化时停止，仅重新确认变化项。规范初始化、必要验证缺口、宿主审批和最终合并仍按各自门禁执行。

## 1. 只读预检与代码规范初始化

1. 结合 `commit-preflight` 结果，从仓库根读取 `fp-docs/manifest.md` 及涉及端 `settings/backend.md` / `frontend.md` 的 `Code Standards`（`Built-in preset`、`Rule resources`、`Applies to`、`Project rule sources`、`Confirmed overrides`），按 `appRoot` 核对已登记规则与插件资源。
2. 当前应用须有可核实的 `django`/`vue` preset 或明确项目规则来源；仅有 manifest、`Unknown`、占位内容或 `none` 且无项目来源即视为未初始化，此时停止并要求运行 `/fp-init` 创建/更新相关 settings；`fp-init` 的逐文件批准不能由 `auto` 代替。资源不可读或冲突也停止。
3. 读共享工程质量契约、内置规范及已登记项目规范（客户规范与本轮指令优先）。本技能不得创建或修改 manifest、backend/frontend settings、`Confirmed overrides` 或内置规则正文。
4. 核对 `commit-preflight` 返回的暂存/未暂存/未跟踪文件与禁用命中。只选用户请求相关文件，保留其他改动；范围不清时普通模式澄清、`auto` 报阻塞。凭据、本地原型资产、生成产物、`.codegraph/` 与私有数据不得纳入提交。

### 普通模式本地提交

本地 review、修复、验证和 commit 不需要远端配置或 PR/MR 鉴权；选定推送阶段才核实推送目的地，选定 PR/MR 阶段才核对宿主能力、目标仓库和目标分支，且均在写入前完成。远端失败不撤销已完成的本地提交。

### 合并提交交接

仅接受 `fp-merge` 的 `caller: fp-merge`、仓库、目标分支、两端 SHA、已批准范围与验证证据；复用普通模式仅本地 commit，不启用 `auto`，不再问推送或 PR/MR。只解冲突、预演或暂停不授权提交；范围扩大或生成产物与规则冲突时先停止。

- 交接与提交前运行 `fp.mjs git merge-state --expected-t <T> --expected-s <S>`，核实仓库、分支、`HEAD=T`、唯一 `MERGE_HEAD=S`、`git ls-files -u` 为空与完整暂存范围；不符时保留现场，不降级普通提交。
- 暂存树与 `T` 同树时，仅在 `T` 尚未包含 `S` 且双亲合并已获批时继续记录历史关系；以 `git write-tree` 核对交接快照。
- 若启用 `pre-merge-commit` 且本次快照未执行，核实钩子来源/授权后运行 `git hook run pre-merge-commit`，失败即停；重新核对索引与工作区，有改写则复审、复测并重判审计。保留 `MERGE_HEAD`，commit 不带路径，交回提交 SHA、父序、最终树及验证结果。

### 自动模式远端预检

自动模式及选定远端阶段的普通模式，在任何 Git 写入前运行 `fp.mjs git commit-preflight --mode push|pr --target <target> --check-remote`，核实：

1. 有效 `pushRemote` 依次核对 `branch.<branch>.pushRemote`、`remote.pushDefault`、`branch.<branch>.remote` 及已确认选择；用 `git remote get-url --push --all <remote>` 取得**实际 push URL**，必须唯一。多个 push URL、无法解析或指向不同仓库时停止，不拿 fetch 上游代替推送目的地；输出脱敏。
2. 用 `git ls-remote --symref <push-url> HEAD` 确认当前分支不是远端默认分支（不把查询结果当作 PR/MR 目标）；核实 PR/MR 宿主识别的仓库与该目的地是**同一仓库**。
3. 仅推送时跳过后续 PR/MR 检查。选 PR/MR 时查询 `git ls-remote --exit-code --heads <push-url> refs/heads/<target>`；不能仅凭退出码，返回的完整引用必须等于 `refs/heads/<target>`（忽略后缀匹配）。用户未选定合并目标、目的地不明、所选目标不存在或源分支与目标相同时停止，不能猜 `main` / `master`，也不能改用远端默认分支。所选目标与远端默认分支不同，都不是冲突，不得因此停止或改写目标。
4. 按实际推送仓库识别平台。GitHub 需已认证宿主能力；GitLab（含自建）“提 merge / 发 MR”默认用 Git push options 创建，不要求 GitLab API、`glab` 或 MCP 登录。无法确定平台时先澄清。
5. GitLab 选 MR 时核实当前项目同源分支的全部开放 MR（不按目标预过滤；`git ls-remote` 不能证明无 MR）：唯一同目标则复用；指向不同目标、存在多条或无法核实时，推送前停止并询问用户。

## 2. 双轨 review、修复与项目规范沉淀

1. 对完整 diff、调用链及测试分别报告 **规范符合性**（规则编号、`path:line`、偏差）和 **代码缺陷**（输入/状态、错误结果、根因、证据）。命中第 3 节数据库适配缺口交给 `fp-db-adapter`。其余确认问题按 `ub-mode` Implementation 分支先复现再修原因并在本 diff 内完成 Make it Right，随后重审 diff 并跑相关测试/静态检查及负向用例。越权或无法安全验证项停止提交。
2. 仅显式约定或多处独立源码/测试证据支持的新规范，查重后在 `fp-docs/settings/code-standards.md` 的 `## Rules` 中按递增 `P001` 写入 Rule、Applies to 和 Evidence（移除空状态行）。只维护已存在、已获批准且列于当前应用 `Project rule sources` 的该文件，不创建或更新其他规则源；单文件偶发现象仅作候选。
3. 需沉淀新规范但该文件缺失、未登记或只读时停止引导 `/fp-init`（`auto` 同停）。规范沉淀纳入本次审查、验证与暂存范围。
4. 检查契约说明、非显然约束注释和复杂度依据。必要验证缺失时普通模式需用户明确接受具体缺口；自动模式以**检查失败**处理并停止，不把未验证冒充通过。

## 3. 精确暂存、commit 和 push

1. 仅用精确路径暂存本轮文件；核对最终 `git diff --cached --stat`、完整 `git diff --cached` 与 `git diff --cached --check`。格式化/hook 改写快照后重审并重测。除已核实的同树双亲合并外不建空 commit。
2. 执行下文“提交前数据库检查”，通过后再创建 commit。
3. 按项目约定写 commit message，在已获提交授权的本轮范围内提交；不绕过 hook，失败先调查且不推送。提交后核实实际 SHA、内容与工作区剩余改动；快照不一致时停止推送与 PR/MR。
4. 未选推送则到此结束。普通模式和 `auto` 都在**推送前**核对分支、上游、唯一脱敏 push URL 与已审 SHA，按入口已确认的推送授权执行，不再提问；固定单一 refspec `refs/heads/<source>:refs/heads/<source>`，不强推、不推目标默认分支。选了 GitLab MR 先按下节分流。

### GitLab MR：首次推送即创建

普通模式和 `auto` 都先复核查重结果与远端源分支 SHA。没有可推更新时不发起推送：已有同目标 MR 只核实和复用，没有则按第 4 节询问。新建前按模板准备标题和正文字段；需自定义时在同一次推送追加独立参数 `-o merge_request.title=<title>` 或 `-o merge_request.description=<description>`（禁实际换行；确认实例支持才用字面 `\n`；必填内容无法通过推送选项满足时，推送前停止并询问用户，不默认改用 API）。仅当已授权、无同源开放 MR 且有待推更新时在首次推送执行一次：

```text
git push -o merge_request.create -o merge_request.target=<target> <remote> refs/heads/<source>:refs/heads/<source>
```

校验分支名保留斜杠路径、逐参数传值；仅推送、复用已有 MR 或 GitHub PR 时不带 MR 选项；不新建分支、不推到目标分支；检查 `push.pushOption`，必要时仅本次 `git -c push.pushOption= push` 清除隐式选项。不得自动合并、删源分支或跳过 CI。

### 提交前数据库检查

1. 从 Git 仓库根运行 `fp.mjs git db-audit-trigger`（底层执行 `git diff --cached --raw -z --no-abbrev --no-renames --ita-invisible-in-index --no-relative --` 并核查 `core.hooksPath` 生效钩子），新增或修改内容从索引读取，以该快照的配置和源码为准，判断是否命中 Django 模型变更（`models.py`/`models/` 等注册入口）或新增 migration / `MIGRATION_MODULES` / 数据库专属补丁（合并交接还查修改或删除的专属替换补丁，分别从 Git 基线与最终暂存快照核对）。工作区未暂存改动不计入。
2. 命中时加载 `fp:fp-db-adapter`（无原生机制读 `${CLAUDE_PLUGIN_ROOT}/skills/fp-db-adapter/SKILL.md`），传入 `caller: fp-commit`、`mode: commit-audit`、`database-scope: all`、Git 基线、最终暂存快照、命中 Django `appRoot` 和触发路径，获取达梦与 OceanBase 逐库结果；加载失败或结果不完整即停。
3. 普通模式和 `auto` 均在适配缺口解决前停止提交；适配方案须用户明确确认后实施，缺少必要验证沿用第 2 节门禁，实施后回到第 2 节复审并重测。
4. 核对生效 `core.hooksPath`、`pre-commit`、`prepare-commit-msg`、`commit-msg`；无法排除 hook 改写数据库审计依据时，在创建 commit 前停止并报告。提交前快照变化时重新判断触发并复审受影响范围。

## 4. PR/MR 与合并

- 普通模式按入口选定的执行终点、仓库和**目标分支**创建或复用 PR/MR，不再询问是否创建或目标；`auto` 创建 PR/MR 后停止。该目标与远端默认分支不同不是冲突，不得改推默认分支。
- **GitHub**：推送后复核目标与开放 PR，同目标复用、目标冲突停，无则用已认证宿主能力创建。
- **GitLab**：推送成功不等于 MR 创建成功；分别核对远端源分支 SHA 与实际 MR 链接/编号（新建表单链接、`Everything up-to-date` 或退出码 0 非创建凭据）。无更新/不支持选项/失败/结果不明时只读核实后停下询问用户，不重复推送，不自动改用 API、装 CLI 或造空提交。
- 标题与正文遵守目标仓库语言/模板，验证、未验证、冲突与阻塞如实填写。
- 创建后读取宿主 PR/MR 与 CI 状态（Claude Desktop 绑定状态，不自行轮询）。普通模式仅在用户明确要求合并、核实检查/冲突/保护规则并再次取得**确认合并**授权后才 merge，不启用平台 auto-merge。

## 完成报告

列出规范初始化状态、review 发现与修复、新规则沉淀、执行检查、提交 SHA、push 远端/源分支、PR/MR 链接与目标、是否合并、数据库审计结论及未执行/阻塞原因。已有 CodeGraph 按共享契约执行一次 `post-write-sync` 且不纳入暂存。
