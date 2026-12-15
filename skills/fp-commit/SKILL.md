---
name: fp-commit
description: 提交代码时必须加载 fp-commit。Use when the user says 提交代码, asks to review and commit current changes, or explicitly invokes fp-commit or fp-commit auto.
---

## FeaturePilot workspace and information layer

插件资源锚定、`${CLAUDE_PLUGIN_ROOT}` 路径映射与缺失即停止规则见 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md`；不要在消费者项目中搜索 `skills/**`。

Read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md` once before acting. Before code review or repair, read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/engineering-quality.md`; its registered `Code Standards` section is the only built-in rule-consumption entry. Before a repair that changes code, also read the Implementation branch of `${CLAUDE_PLUGIN_ROOT}/skills/_shared/ub-mode.md`. If this project already has `.codegraph/` and code location or source writes are involved, read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/codegraph.md` and follow its dirty-after-write/post-write-sync rules; never create an index for this workflow.

# FeaturePilot Commit

本技能按“入口选择 → 规范门禁 → review、修复与验证 → 精确暂存与提交前数据库检查 → 已选 Git/PR 阶段”执行。用户的提交请求授权当前范围的审查、修复与提交；普通模式的远端动作由本轮入口选择授权，最终合并仍有独立安全门禁。`fp-final-review` 的整分支归档门禁仍由它自己负责，本技能不冒充终审。

## 输入和授权

- **普通模式**为默认。仅本轮用户显式选择 `fp-commit auto` 或明确要求本技能的 `auto` 模式，才启用自动模式；不能从宿主权限的 Auto/Bypass、历史选择或配置推断。保留宿主工具的审批和安全限制，技能本身不能绕过。
- **自动模式**不逐步询问：预检通过后自行完成 review、必要修复、验证、commit、push 和 PR/MR 创建。PR/MR 目标是用户选定的合并目标，不是远端默认分支；未选定时只补问这一项。创建 PR/MR 后停止，**不自动合并**，也不启用平台 auto-merge。步骤中遇到阻塞时立即停止，报告已发生的写入/远端动作，不降级为跳过门禁。
- 普通模式使用下节的入口选择；选择推送或 PR/MR 不等于开启 `auto`。用户明确说“只提交”“不推送”“不建 PR”时，遵守当前更窄授权，不再邀请扩大执行范围。

## 0. 入口一次性选择

若由 `fp-merge` 交接，先按第 1 节“合并提交交接”核实本段真实授权，再复用已确定的入口选项。仅有调用标记或 `MERGE_HEAD` 不能证明授权。

先只读核对当前仓库、分支、改动范围和本轮输入；从本地 Git 配置/refs 预填候选信息，未核实值标明待核实，不猜 `main` / `master`。普通模式在 review、修复和任何 Git 写入前完成入口选择。本轮已明确的选项直接复用，不重复询问；其余选项集中在同一次原生问答中，一次收齐所有未明确的选项。支持多问题的工具只调用一次；无原生问答时用一条消息展示完整选择表，不逐项往返。

| 选项 | 本轮选择与条件 |
| --- | --- |
| 模式 | 普通（默认）或显式 `auto`，同时展示各自边界。 |
| 执行终点 | 仅本地 commit / commit + push / commit + push + PR/MR。选择意味着批准对应阶段，范围仍限本轮已确认改动。 |
| 推送目的地 | 选 push 时确认 remote、脱敏的实际 push URL、源分支和上游；目标固定为同名 topic 分支。候选唯一也要随方案展示，不能把发现配置当作远端授权。 |
| PR/MR 目标 | 选 PR/MR 时确认与推送目的地一致的仓库和目标分支；候选来自 Git 信息，选定后再核实远端存在。 |
| 合并意向 | 选 PR/MR 时选择不合并（默认）或检查通过后申请最终合并；入口合并意向不等于最终合并授权。 |

- 按用户已给出的执行终点裁剪问题；条件字段可在同一表单选“不适用”。仅本地提交时远端字段记为 N/A，不要求远端查询或 PR/MR 鉴权。未选 PR/MR 时，其目标和合并意向记为 N/A；明确“不合并”不再提问合并意向。仅有“提交代码”尚未选定执行终点，先展示上述选择，而不是先 commit。
- 本轮已显式选择 `auto` 时，固定完整执行终点和“不合并”。PR/MR 目标用用户本轮选定的合并目标；未选定时只补问这一项，不展示其余问卷，也不用远端默认分支填充。回答中选择 `auto` 同样是本轮显式选择；两个合并目标相互冲突，或与完整执行终点、“不合并”相互冲突时停止。普通模式只补冲突或缺失项。
- 入口选择仅授权所选阶段及目的地，未选阶段不执行。收齐后用一段摘要记录本轮方案并执行，commit 后不再询问是否 push，push 后不再询问是否创建 PR/MR。恢复同一工作流时复用已确认选项和完成状态，不重复提交；其他轮次的选择不作为本轮授权。
- 目的地、源分支、目标分支或变更范围变化时停止，仅重新确认变化项；范围内修复产生的新提交 SHA 在提交后核验，不要求入口预知哈希。规范初始化、必要验证缺口、宿主工具审批和最终合并仍按各自门禁处理，入口选择不提供豁免。

## 1. 只读预检与代码规范初始化

1. 从 Git 仓库根定位 `fp-docs/manifest.md`，先按索引读取当前变更涉及的 `fp-docs/settings/backend.md` 或 `frontend.md` 的 `Code Standards`，分端/按 appRoot 核对 `Built-in preset`、`Rule resources`、`Applies to`、`Project rule sources` 和 `Confirmed overrides`。读取客户已登记的实际规则路径与插件已安装资源，不把消费项目的 `skills/**` 当插件副本。
2. 当前应用须有可核实、可读取的 `django` / `vue` 已登记 preset，或有明确的已登记项目规则来源。仅有 manifest、`Unknown`、占位内容、`none` 且没有项目来源均表示规范未初始化。此时停止并要求运行 `/fp-init` 创建/更新相关 settings；`fp-init` 的逐文件批准不能由 `auto` 代替。已登记资源不可读或互相冲突也停止，不以源码习惯私自补写设置。
3. 读取共享工程质量契约、当前端内置规范及已登记项目规范，按 appRoot/版本限制适用；客户明确规范和本轮用户指令优先。规范登记只由 `fp-init` 更新，本技能不能创建或修改 manifest、backend/frontend settings、`Confirmed overrides` 或插件内置规则正文。
4. 核对 `git status`、已暂存和未暂存 diff、未跟踪文件、当前分支、上游远端、目标宿主与本轮改动范围。只选用户请求相关文件，保留其他暂存和工作区内容；若无法区分或已暂存内容含范围外文件，普通模式先澄清，自动模式报阻塞。凭据、本地原型资产、生成产物、CodeGraph 索引与私有数据不能纳入提交。

### 普通模式本地提交

本地 review、修复、验证和 commit 不需要远端配置或 PR/MR 鉴权；用户要求“只提交”时完成本地步骤后结束。入口选定推送阶段才核实其实际推送目的地，入口选定 PR/MR 阶段才核对宿主能力、目标仓库和已选目标分支；这些检查在 review、修复和 Git 写入前完成，不留到 commit 后补选。远端步骤运行中失败不撤销已完成的本地提交。

### 合并提交交接

仅接受 `fp-merge` 提供的 `caller: fp-merge`、仓库、目标分支、两端 SHA、已批准范围与验证证据。复用本轮普通模式的仅本地 commit 选择，不启用 `auto`，不再问推送或 PR/MR。只解冲突、预演或暂停不授权提交。范围扩大时停止并重新确认。生成产物仍受第 1 节限制，项目要求入库却与规则冲突时先报告并停止。

- 准备合并前仅核对本地前提。实际交接和提交前均须核实当前仓库、分支、`HEAD=T`、唯一 `MERGE_HEAD=S`、`git ls-files -u` 为空和完整暂存范围。状态不符时保留现场，不降级为普通提交、不重新发起合并。
- 暂存树与 `T` 同树时，只有 `T` 尚未包含 `S` 且本段双亲合并已获批准才继续。此时需要记录历史关系，不能按无差异退出，也不用放宽普通空提交限制。
- `merge --no-commit` 后单独提交不会自动运行 `pre-merge-commit`。若项目启用该合并检查且本次快照尚未执行，先核实钩子来源、影响和授权，再用 `git hook run pre-merge-commit` 执行，失败即停。重新核对索引及工作区，若有改写，重新审查与验证后再进行最终快照审计。保留正常提交钩子。
- 以 `git write-tree` 核对交接快照。仅复用同一父序、暂存树、工作区内容和环境下仍有效的验证证据。保留规范、双轨审查、验证、钩子和数据库检查。修复或钩子改写后复审、复测并重判审计。保留 `MERGE_HEAD`，只提交完整已审索引，commit 不带路径。交回提交 SHA、实际父序、最终已审树及验证结果，父序或树不符立即阻塞后续段。

### 自动模式远端预检

自动模式在任何 Git 写入前完成下列预检；普通模式按入口选定的远端阶段复用相关检查，不因入口已授权而省略核验。

1. 按 Git 的有效推送配置解析 remote：依次核对 `branch.<branch>.pushRemote`、`remote.pushDefault`、`branch.<branch>.remote` 及已确认的选择。配置缺失或多个候选无法唯一确定时停止，不拿 fetch 上游代替推送目的地。
2. 用 `git remote get-url --push --all <remote>` 取得 Git 已处理 `pushurl`、`pushInsteadOf` / URL rewriting 的**实际 push URL**；必须唯一。多个 push URL、无法解析或指向不同仓库时停止。用 `git ls-remote --symref <push-url> HEAD` 只核对当前分支是不是这个目的地的远端默认分支，不把查询结果当作 PR/MR 目标，不通过 remote 别名查询 fetch URL。核实 PR/MR 宿主识别的仓库与该目的地是**同一仓库**，后续请求固定该仓库标识；输出 URL 时脱敏，凭据不进入日志/正文。
3. 确认当前分支是 topic 分支，当前就在远端默认分支时停止。仅推送时跳过后续 PR/MR 检查。选了 PR/MR 才在实际 push URL 上查 `git ls-remote --exit-code --heads <push-url> refs/heads/<target>`。不能仅凭退出码，返回的完整引用必须等于 `refs/heads/<target>`；忽略后缀匹配结果。用户未选定合并目标、目的地不明、所选目标不存在或源分支与目标相同时停止，不能猜 `main` / `master`，也不能改用远端默认分支。查不到默认分支，或所选目标与远端默认分支不同，都不是冲突，不得因此停止或改写目标。
4. 按实际推送仓库识别平台。GitHub 创建 PR 仍须已认证的宿主能力。GitLab（含自建实例）中“提 merge / 发 MR”指创建或复用合并请求，不是直接合并。默认用 Git push options 创建，不要求 GitLab API、`glab` 或 MCP 登录，不先询问工具偏好。平台无法确定时先澄清。
5. GitLab 选了 MR 时，核实当前项目同源分支的全部开放 MR，不按目标预先过滤。用可用的只读查询、可信页面或用户本轮明确核实的结果。`git ls-remote` 只能证明引用，不能证明没有 MR。唯一同目标则复用；指向不同目标、存在多条或无法核实时，推送前停止并询问用户具体缺口。确认没有开放 MR 才允许创建。

## 2. 双轨 review、修复与项目规范沉淀

1. 按本次改动的完整 diff、受影响调用链及必要测试检查，分别报告 **规范符合性**（规则编号、`path:line`、偏差）和 **代码缺陷**（具体输入/状态、错误结果、根因及证据）。将第 3 节触发条件涵盖的数据库适配缺口交给 `fp-db-adapter`，由它负责适配方案和确认。其余已确认问题先在本轮范围内修复；修复代码时按 ub-mode Implementation 分支先复现再改原因，并在修复后的 diff 内完成 Make it Right。涉及新需求、越权文件或无法安全验证的阻塞项不继续提交。修复后重新审查实际 diff，运行项目已有的相关测试/静态检查及必要负向用例，逐项记录通过、失败、未验证。
2. 只有显式项目约定或多个独立的当前源码/测试证据支持、且无相反约定时，才把尚未记录的可执行项目规则视为“新规范”。单个文件的偶然命名或单次缺陷只报告为候选，不升级为强制规则。对确定的新规范检查重复/冲突及适用端，在 `fp-docs/settings/code-standards.md` 的 `## Rules` 中按递增 `P001` 等 Rule ID 写入 Rule、Applies to（appRoot、端、版本）和 Evidence；移除空状态行。只维护已存在、已获批准且列于当前应用 `Project rule sources` 的该文件，不创建或更新其他规则源。
3. 若已经确认需要沉淀新规范，但上述文档缺失、未登记或只读，先停止并引导 `/fp-init` 完成逐文件批准与登记；自动模式同样停止。尚不成立的候选只在报告中说明，不阻塞已验证代码的提交。规范沉淀本身进入本次审查、验证及暂存范围，不能在提交后悄悄补写。
4. 检查本次新/改变行为对象的契约说明、非显然约束注释和复杂度依据；无依据新增复杂度或失效说明按共享工程质量契约修复。必要验证缺失时普通模式需用户明确接受具体缺口；自动模式以**检查失败**处理并停止，不把未验证冒充通过。

## 3. 精确暂存、commit 和 push

1. 审查完成后只用精确路径暂存本轮文件；核对最终 `git diff --cached --stat`、完整 `git diff --cached` 与 `git diff --cached --check`，检查敏感内容、生成物和用户范围外暂存。部分暂存时验证实际提交组合。格式化、hook 或再编辑改变快照后，重审 diff 并重跑受影响验证。除第 1 节已核实的同树双亲合并外，无可提交内容就报告，不创建空 commit。
2. 执行下文“提交前数据库检查”。达到适用的审计和验证条件后才创建 commit。
3. 提交信息按目标项目约定生成；在已获提交授权的本轮范围内提交。hook 失败先调查，不能绕过；提交失败不推送。提交后核实实际 SHA、提交内容与已审暂存快照、工作区剩余变更。如实际内容与审计快照不一致，停止推送及创建 PR/MR。
4. 入口未选推送则在本地提交后结束。普通模式和 `auto` 都在**推送前**核对当前分支、上游、唯一实际 push URL 及已审提交 SHA，展示脱敏目的地与 SHA。按入口已确认的推送授权执行，不再提问。仅推送同名 topic 分支，固定单一 refspec `refs/heads/<source>:refs/heads/<source>`。不依赖默认 refspec，不强推、不推送目标默认分支。选了 MR 时先按下节分流，不能先做普通推送再补创建选项。

### GitLab MR：首次推送即创建

普通模式和 `auto` 都先复核第 1 节的查重结果和远端同名源分支 SHA。没有可推更新时不发起推送：已有同目标 MR 只核实和复用；没有则按第 4 节询问。

新建前按项目语言、模板和本次验证证据准备标题和正文字段。有必填内容且服务端默认不能满足时，在同一次推送追加 `-o merge_request.title=<title>` 或 `-o merge_request.description=<description>`，各值作为独立参数。不能传入实际换行；确认该实例支持时才用字面 `\n` 表示正文换行。必填内容无法通过推送选项满足时，推送前停止并询问用户。不要为此默认改用 API。

仅当已授权 GitLab MR、确认无同源开放 MR 且有已审更新待推，才在首次推送时默认执行一次：

```text
git push -o merge_request.create -o merge_request.target=<target> <remote> refs/heads/<source>:refs/heads/<source>
```

- `<remote>` 必须仍解析为已核实的唯一 push URL。`<source>` 是当前分支，`<target>` 是用户选定且已复核存在的目标短名。校验分支名，保留完整斜杠路径，逐个参数传值，不拼接 shell 命令。目标仅用于 MR，不新建分支、不把代码推到目标分支。
- 仅推送、复用已有 MR 或 GitHub PR 时不带 MR 选项。检查 `push.pushOption`，必要时仅本次用 `git -c push.pushOption= push` 清除隐式选项，保留原仓库配置。不得绕过项目强制规则、自动合并、删除源分支或跳过 CI。推送失败立即停止写入，GitLab MR 的异常按第 4 节处理。

### 提交前数据库检查

1. 从 Git 仓库根运行 `git diff --cached --raw -z --no-abbrev --no-renames --ita-invisible-in-index --no-relative --`，获取全部最终暂存路径、状态和 Git 对象 ID。新增或修改内容从索引读取，删除项查 Git 基线。首次提交以空树为基线。以该快照的配置和源码为准，判断是否命中两类 Django 变更。
   - Django 模型变更，包括 `models.py`、`models/` 和项目实际注册的其他模型入口。
   - 新增 migration 文件，包括 `migrations/`、`MIGRATION_MODULES` 指向的模块和实际加载的数据库专属补丁。确认新增文件是迁移模块后才命中。合并交接还须检查修改或删除的专属替换补丁，分别从 Git 基线与最终暂存快照核对实际加载路径和映射，任一侧生效即触发双库审计。

   确认无命中时记录不适用。候选的归属或暂存内容无法核实时，补齐证据后再决定。工作区中未纳入最终暂存的改动不计入审计。
2. 命中时，通过宿主原生技能机制加载 `fp:fp-db-adapter`。原生机制不可用时，按共享 workspace 契约映射可信插件根，读取 `${CLAUDE_PLUGIN_ROOT}/skills/fp-db-adapter/SKILL.md`。传入 `caller: fp-commit`、`mode: commit-audit`、`database-scope: all`、Git 基线、最终暂存快照，以及命中的 Django `appRoot` 和触发路径。获取达梦和 OceanBase 的逐库结果，加载失败或结果不完整时停止提交。
3. 普通模式和 `auto` 均在适配缺口解决前停止提交。由适配技能输出完整文件级方案，等待用户明确确认后才实施。若证据缺失影响适配判断或范围，先补齐证据。缺少必要验证沿用第 2 节门禁，必要验证失败时停止。适配实施后回到第 2 节复审并重新验证。变更范围扩大时按入口规则确认变化项，再精确暂存。
4. 核对生效的 `core.hooksPath`（未配置时用 Git 默认路径）、`pre-commit`、`prepare-commit-msg`、`commit-msg` 及其实际调用。无法排除 hook 改写数据库审计依据时，在创建 commit 前停止并报告相关钩子。即使当前无需适配审计，也要排除钩子新增迁移等触发变更的可能。保留项目原有钩子。
5. 创建 commit 前核对 Git 基线和最终暂存内容与审计依据一致。快照变化时重新判断触发并复审受影响范围，通过后再提交。

## 4. PR/MR 与合并

- 普通模式按入口选定的执行终点、仓库和**目标分支**创建或复用 PR/MR，不再询问是否创建或目标。仅推送时到此结束。`auto` 使用用户选定的目标，**创建 PR/MR 后停止**。该目标与远端默认分支不同不是冲突，不得改推默认分支。
- **GitHub**：成功推送后复核目标，查询同仓同源开放 PR。同目标复用并核对提交，目标冲突时停；没有则通过已认证的宿主能力创建。推送失败不创建 PR。
- **GitLab**：推送成功不等于 MR 创建成功。分别核对远端源分支 SHA 和 MR。根据 GitLab 返回的实际 MR 链接或编号、可用的只读证据核实项目、源、目标及提交。新建表单链接、`Everything up-to-date` 或退出码 0 都不是创建凭据。已有 MR 只验证和复用，不重复创建。
- **GitLab 例外**：没有可推更新、服务端不支持选项、推送失败、MR 创建失败或结果不明时，先只读核实已完成的步骤。若仍有缺口，两种模式都停下说明推送和 MR 各自状态，再询问用户如何继续（如提供已有 MR 链接、手动创建或授权其他方式）。不重复推送，不自动改用 API、安装 CLI、造空提交或换分支。恢复时只处理未完成项。
- 标题和正文遵守目标仓库语言和模板，摘要、测试、未验证项、冲突及阻塞如实填写。推送选项未设置的内容不得声称已写入。创建与最终合并是两个动作。
- 创建后读取宿主提供的 PR/MR 状态；在 Claude Desktop 有绑定状态工具时按宿主流程绑定并读取 CI，不自行轮询。自动模式报告链接、目标与当前检查状态，**不自动合并**。普通模式只有在用户询问或明确选择合并时，才核实当前检查、冲突、保护规则和目标；条件满足后再次取得**确认合并**授权，才执行平台 merge。检查未完成、失败、冲突或权限不足时停止并说明，不启用平台 auto-merge。

## 完成报告

分别列出规范初始化状态、review 发现及修复、项目新规则是否沉淀、实际执行的检查、提交 SHA、push 的远端/源分支、PR/MR 链接与目标，以及是否合并。触发数据库审计时，报告命中路径、逐库结论、已验证层级及阻塞项。每个未执行阶段和阻塞原因都写明；创建请求不等于已合并或 CI 通过。已有 CodeGraph 在源码写后按共享契约做一次 `post-write-sync`；它的派生索引不进入暂存范围。
