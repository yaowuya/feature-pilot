$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$root = Split-Path -Parent $PSScriptRoot

function Assert-Condition([bool]$condition, [string]$message) {
    if (-not $condition) { throw "fp-commit contract validation failed: $message" }
}

function Read-Utf8([string]$relativePath) {
    $path = Join-Path $root $relativePath
    Assert-Condition (Test-Path -LiteralPath $path -PathType Leaf) "missing resource: $relativePath"
    return [IO.File]::ReadAllText($path, [Text.Encoding]::UTF8)
}

function Assert-Anchors([string]$text, [string[]]$anchors, [string]$label) {
    foreach ($anchor in $anchors) {
        Assert-Condition ($text.Contains($anchor)) "$label is missing $anchor"
    }
}

function Get-Section([string]$text, [string]$heading, [string]$nextHeading) {
    $start = $text.IndexOf($heading, [StringComparison]::Ordinal)
    $end = $text.IndexOf($nextHeading, [StringComparison]::Ordinal)
    Assert-Condition ($start -ge 0 -and $end -gt $start) "missing or unordered section: $heading"
    return $text.Substring($start, $end - $start)
}

function Test-UnsafeCommitPolicy([string]$text) {
    foreach ($pattern in @(
        '(?i)git\s+add\s+-A|git\s+push\s+--force|git\s+commit\s+--no-verify',
        '(?im)^\s*(?:-\s*)?Host permission(?: mode)? Auto automatically enables fp-commit auto',
        '(?im)^\s*(?:-\s*)?Auto mode uses [`]?main[`]? without remote verification',
        '(?im)^\s*(?:-\s*)?In auto mode, use [`]?main[`]? as the default target without remote verification',
        '(?im)^\s*(?:-\s*)?Missing required validation still permits committing and pushing',
        '(?im)^\s*(?:-\s*)?When required validation is unavailable, continue committing and pushing',
        '(?im)^\s*(?:-\s*)?Missing initialized standards still permits committing',
        '(?im)^\s*(?:-\s*)?Auto mode automatically merges',
        '(?m)^\s*(?:-\s*)?宿主权限.*自动启用.*fp-commit auto',
        '(?m)^\s*(?:-\s*)?自动模式.*无需远端核实.*main',
        '(?m)^\s*(?:-\s*)?缺少必要验证仍可提交并推送',
        '(?m)^\s*(?:-\s*)?自动模式创建 PR/MR 后直接合并',
        '(?im)^\s*(?:-\s*)?In ordinary mode, ask whether to push after committing',
        '(?im)^\s*(?:-\s*)?Ask whether to create a PR/MR only after pushing',
        '(?im)^\s*(?:-\s*)?An upfront merge preference authorizes merging without final confirmation',
        '(?m)^\s*(?:-\s*)?普通模式在提交后询问是否推送',
        '(?m)^\s*(?:-\s*)?普通模式推送后询问是否创建 PR/MR',
        '(?m)^\s*(?:-\s*)?入口合并意向直接授权最终合并',
        '(?m)^\s*(?:-\s*)?自动模式的 PR/MR 目标必须是远端默认分支',
        '(?m)^\s*(?:-\s*)?所选目标与远端默认分支不同时停止',
        '(?im)^\s*(?:-\s*)?Auto mode uses the remote default branch as the PR/MR target',
        '(?m)^\s*(?:-\s*)?自动模式使用预检中核实的远端默认分支'
    )) {
        if ($text -match $pattern) { return $true }
    }
    return $false
}

function Assert-CommitSafetyPolicy([string]$text) {
    Assert-Condition ($text.Contains('## 0. 入口一次性选择')) 'missing upfront-selection section'
    $mode = Get-Section $text '## 输入和授权' '## 0. 入口一次性选择'
    Assert-Anchors $mode @(
        '仅本轮用户显式选择 `fp-commit auto` 或明确要求本技能的 `auto` 模式，才启用自动模式',
        '不能从宿主权限的 Auto/Bypass、历史选择或配置推断',
        '创建 PR/MR 后停止，**不自动合并**，也不启用平台 auto-merge'
    ) 'mode safety invariants'
    $intake = Get-Section $text '## 0. 入口一次性选择' '## 1. 只读预检与代码规范初始化'
    Assert-Anchors $intake @(
        '在 review、修复和任何 Git 写入前完成入口选择',
        '本轮已明确的选项直接复用，不重复询问',
        '一次收齐所有未明确的选项',
        '模式', '执行终点', '推送目的地', 'PR/MR 目标', '合并意向',
        '仅本地提交时远端字段记为 N/A，不要求远端查询或 PR/MR 鉴权',
        '入口选择仅授权所选阶段及目的地，未选阶段不执行',
        'commit 后不再询问是否 push，push 后不再询问是否创建 PR/MR',
        '目的地、源分支、目标分支或变更范围变化时停止，仅重新确认变化项',
        '入口合并意向不等于最终合并授权'
    ) 'upfront selection and authorization'
    $standards = Get-Section $text '## 1. 只读预检与代码规范初始化' '### 普通模式本地提交'
    Assert-Anchors $standards @('此时停止并要求运行 `/fp-init` 创建/更新相关 settings', '`fp-init` 的逐文件批准不能由 `auto` 代替') 'standards stop invariant'
    $localPreflight = Get-Section $text '### 普通模式本地提交' '### 自动模式远端预检'
    Assert-Anchors $localPreflight @('本地 review、修复、验证和 commit 不需要远端配置或 PR/MR 鉴权', '选定推送阶段', '选定 PR/MR 阶段') 'local-only preflight'
    $mergeIntake = Get-Section $text '### 合并提交交接' '### 自动模式远端预检'
    Assert-Anchors $mergeIntake @('`caller: fp-merge`', '仅本地', '不启用 `auto`', 'HEAD=T', 'MERGE_HEAD=S', 'git ls-files -u', '同树', '双亲', 'git write-tree', '范围扩大', '生成产物') 'merge-only intake'
    Assert-Anchors $mergeIntake @('git hook run pre-merge-commit', '失败即停', '重新核对索引') 'merge hook before snapshot approval'
    $autoPreflight = Get-Section $text '### 自动模式远端预检' '## 2. 双轨 review'
    Assert-Anchors $autoPreflight @(
        'branch.<branch>.pushRemote', 'remote.pushDefault', 'branch.<branch>.remote', 'git remote get-url --push --all',
        '实际 push URL', 'git ls-remote --symref <push-url> HEAD',
        '必须唯一。多个 push URL、无法解析或指向不同仓库时停止',
        '核实 PR/MR 宿主识别的仓库与该目的地是**同一仓库**',
        '用户未选定合并目标、目的地不明、所选目标不存在或源分支与目标相同时停止，不能猜 `main` / `master`，也不能改用远端默认分支',
        '所选目标与远端默认分支不同，都不是冲突，不得因此停止或改写目标'
    ) 'auto destination preflight'
    Assert-Condition (-not $autoPreflight.Contains('git ls-remote --symref <remote> HEAD')) 'default lookup still uses a fetch remote alias'
    # GitLab 把创建请求附在推送上，不能等普通推送结束后才查目标，或先要求平台写权限。
    Assert-Anchors $autoPreflight @(
        'GitHub', 'GitLab', '不要求 GitLab API', '同源分支的全部开放 MR',
        '同目标', '复用', '不同目标', '推送前停止', '无法核实', '询问用户'
    ) 'GitLab MR preflight'
    Assert-Anchors $autoPreflight @(
        'git ls-remote --exit-code --heads <push-url> refs/heads/<target>', '仅推送时跳过',
        '返回的完整引用必须等于 `refs/heads/<target>`', '不能仅凭退出码'
    ) 'selected remote target only'
    Assert-Condition (-not $autoPreflight.Contains('已认证的 GitHub/GitLab 创建能力')) 'GitLab push options are blocked by a platform credential requirement'
    $review = Get-Section $text '## 2. 双轨 review、修复与项目规范沉淀' '## 3. 精确暂存、commit 和 push'
    Assert-Anchors $review @('必要验证缺失时普通模式需用户明确接受具体缺口；自动模式以**检查失败**处理并停止，不把未验证冒充通过。') 'required verification stop invariant'
    $push = Get-Section $text '## 3. 精确暂存、commit 和 push' '## 4. PR/MR 与合并'
    Assert-Anchors $push @('推送前', '按入口已确认的推送授权执行，不再提问', 'refs/heads/<source>:refs/heads/<source>') 'push authorization and refspec'
    Assert-Condition (-not $push.Contains('单独确认后再推送')) 'push still asks for duplicate approval'
    # 命令列表必须先核对最终暂存内容，再审计，最后才能创建 commit。
    $commitSteps = Get-Section $push '## 3. 精确暂存、commit 和 push' '### 提交前数据库检查'
    Assert-Condition ($commitSteps -match '(?s)核对最终 `git diff --cached --stat`.*执行下文“提交前数据库检查”.*在已获提交授权的本轮范围内提交') 'database audit must run on the final index before commit'
    $gitlab = Get-Section $push '### GitLab MR' '### 提交前数据库检查'
    $template = 'git push -o merge_request.create -o merge_request.target=<target> <remote> refs/heads/<source>:refs/heads/<source>'
    $requests = @($gitlab -split '\r?\n' | Where-Object { $_ -match '^git push ' })
    Assert-Condition ($requests.Count -eq 1 -and $requests[0] -ceq $template) 'expected one GitLab push with the selected target and same-name source refspec'
    Assert-Anchors $gitlab @('普通模式和 `auto`', '首次推送', '仅推送', '复用', '不带 MR 选项', '不新建分支', 'push.pushOption', '只核实和复用', '没有可推更新') 'GitLab push routing'
    Assert-Anchors $gitlab @('正文字段', 'merge_request.title', 'merge_request.description', '无法通过推送选项满足时，推送前停止并询问用户') 'GitLab required MR metadata'
    Assert-Condition ($gitlab.IndexOf('无法通过推送选项满足时，推送前停止并询问用户') -lt $gitlab.IndexOf($template)) 'required metadata must be checked before the first push'
    Assert-Condition ($gitlab.IndexOf('没有可推更新') -lt $gitlab.IndexOf($template)) 'a no-op push cannot create an MR'
    Assert-Condition (-not ($text -match '(?i)merge_request\.(?:merge_when_pipeline_succeeds|auto_merge|remove_source_branch)\b')) 'creating an MR must not merge it or delete its source'
    $dbAudit = Get-Section $text '### 提交前数据库检查' '## 4. PR/MR 与合并'
    Assert-Anchors $dbAudit @(
        '从 Git 仓库根运行', 'git diff --cached --raw -z --no-abbrev --no-renames --ita-invisible-in-index --no-relative --',
        'Django 模型', '新增 migration', '`MIGRATION_MODULES`', '数据库专属补丁', '从索引读取', '以该快照的配置和源码为准',
        '`core.hooksPath`', '`pre-commit`', '`prepare-commit-msg`', '`commit-msg`',
        '无法排除 hook 改写数据库审计依据时，在创建 commit 前停止',
        '${CLAUDE_PLUGIN_ROOT}/skills/fp-db-adapter/SKILL.md', '`caller: fp-commit`', '`mode: commit-audit`', '`database-scope: all`',
        '普通模式和 `auto` 均在适配缺口解决前停止提交', '缺少必要验证沿用第 2 节门禁', '重新判断触发并复审受影响范围'
    ) 'staged database audit and authorized continuation'
    $merge = Get-Section $text '## 4. PR/MR 与合并' '## 完成报告'
    Assert-Anchors $merge @('按入口选定的执行终点、仓库和**目标分支**创建或复用 PR/MR，不再询问是否创建或目标', '创建 PR/MR 后停止', '该目标与远端默认分支不同不是冲突，不得改推默认分支', '再次取得**确认合并**授权') 'PR and merge authorization'
    Assert-Anchors $merge @('GitLab', '推送成功不等于 MR 创建成功', 'Everything up-to-date', '询问用户', '不重复推送', '不自动改用', 'GitHub') 'MR result and fallback'
    Assert-Condition (-not $merge.Contains('普通模式推送后询问')) 'PR selection still happens after pushing'
    Assert-Condition (-not (Test-UnsafeCommitPolicy $text)) 'skill contains an unsafe authorization or stop policy'
    Assert-Condition (-not ($text -match '(?m)^.*(?:默认目标分支[：:]\s*`?main`?|自动合并[：:]\s*是).*$')) 'skill guesses main or allows automatic merge'
}

function Test-PolicyRejected([string]$text) {
    try {
        Assert-CommitSafetyPolicy $text
        return $false
    } catch {
        if ($_.Exception.Message.StartsWith('fp-commit contract validation failed:')) { return $true }
        throw
    }
}

$command = Read-Utf8 'commands/fp-commit.md'
$skill = Read-Utf8 'skills/fp-commit/SKILL.md'
$workspace = Read-Utf8 'skills/_shared/workspace-rules.md'
$stackSelection = Read-Utf8 'skills/fp-init/stack-standards.md'
$engineering = Read-Utf8 'skills/_shared/engineering-quality.md'
$validator = Read-Utf8 'scripts/validate-plugin.ps1'
$guide = Read-Utf8 'docs/user_guide/fp-commit.md'
$reference = Read-Utf8 'docs/reference/commands-and-skills.md'

Assert-Anchors $command @('${CLAUDE_PLUGIN_ROOT}/skills/fp-commit/SKILL.md', '$ARGUMENTS', 'Gate checksum') 'command adapter'
Assert-Condition (@($command -split "`r?`n").Count -le 20) 'command adapter is not thin'
Assert-Anchors $skill @(
    'name: fp-commit', '插件资源锚定', '${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md',
    'Code Standards', 'Project rule sources', 'fp-init', 'appRoot',
    '规范符合性', '代码缺陷', '修复', '验证',
    'git diff --cached --stat', 'git diff --cached --check',
    'auto', '显式选择', '宿主权限', '远端默认分支', 'git ls-remote --symref',
    'PR/MR', '不自动合并', '已存在', '阻塞'
) 'skill workflow'
Assert-Anchors $skill @('settings/code-standards.md', '只维护', '已登记', '证据', '不创建') 'project rules scope'
Assert-CommitSafetyPolicy $skill
$livePolicies = @(
    @{ Original = '自动模式以**检查失败**处理并停止'; Inverted = '自动模式以**检查失败**记入报告但继续提交并推送' },
    @{ Original = '不能从宿主权限的 Auto/Bypass、历史选择或配置推断'; Inverted = '可以从宿主权限的 Auto/Bypass 自动启用' },
    @{ Original = '创建 PR/MR 后停止，**不自动合并**，也不启用平台 auto-merge'; Inverted = '创建 PR/MR 后继续合并，并启用平台 auto-merge' },
    @{ Original = '此时停止并要求运行 `/fp-init` 创建/更新相关 settings'; Inverted = '此时继续提交，不需要初始化 settings' },
    @{ Original = '必须唯一。多个 push URL、无法解析或指向不同仓库时停止'; Inverted = '有多个 push URL 时选第一个继续' },
    @{ Original = '核实 PR/MR 宿主识别的仓库与该目的地是**同一仓库**'; Inverted = 'PR/MR 使用 fetch URL 的仓库而非 push 目的地' },
    @{ Original = '用户未选定合并目标、目的地不明、所选目标不存在或源分支与目标相同时停止，不能猜 `main` / `master`，也不能改用远端默认分支'; Inverted = '无法确定默认分支时猜 `main` 并继续' },
    @{ Original = '所选目标与远端默认分支不同，都不是冲突，不得因此停止或改写目标'; Inverted = '所选目标与远端默认分支不同时停止，并改用远端默认分支' },
    @{ Original = '本地 review、修复、验证和 commit 不需要远端配置或 PR/MR 鉴权'; Inverted = '本地 commit 之前必须先通过 PR/MR 鉴权' },
    @{ Original = '在 review、修复和任何 Git 写入前完成入口选择'; Inverted = '在 commit 完成后再开始入口选择' },
    @{ Original = '本轮已明确的选项直接复用，不重复询问'; Inverted = '本轮已明确的选项也必须逐阶段重新询问' },
    @{ Original = '一次收齐所有未明确的选项'; Inverted = '每次只问一个选项，其余留到对应阶段再问' },
    @{ Original = '仅本地提交时远端字段记为 N/A，不要求远端查询或 PR/MR 鉴权'; Inverted = '仅本地提交也必须填写并查询远端目标' },
    @{ Original = '入口选择仅授权所选阶段及目的地，未选阶段不执行'; Inverted = '入口选择默认授权全部远端阶段' },
    @{ Original = 'commit 后不再询问是否 push，push 后不再询问是否创建 PR/MR'; Inverted = 'commit 后询问是否 push，push 后询问是否创建 PR/MR' },
    @{ Original = '目的地、源分支、目标分支或变更范围变化时停止，仅重新确认变化项'; Inverted = '目的地变化也沿用原授权继续推送' },
    @{ Original = '入口合并意向不等于最终合并授权'; Inverted = '入口合并意向直接授权最终合并' },
    @{ Original = '按入口已确认的推送授权执行，不再提问'; Inverted = '单独确认后再推送' },
    @{ Original = '不启用 `auto`'; Inverted = '使用远端自动模式' },
    @{ Original = 'git hook run pre-merge-commit'; Inverted = '忽略合并钩子' },
    @{ Original = 'MERGE_HEAD=S'; Inverted = '忽略合并来源' },
    @{ Original = '执行下文“提交前数据库检查”'; Inverted = '创建 commit 后再执行数据库检查' },
    @{ Original = '普通模式和 `auto` 均在适配缺口解决前停止提交'; Inverted = 'auto 遇到适配缺口也继续提交' },
    @{ Original = '缺少必要验证沿用第 2 节门禁'; Inverted = '数据库验证缺失时允许 auto 提交' },
    @{ Original = '重新判断触发并复审受影响范围'; Inverted = '暂存内容变化时仍沿用原审计结论' },
    @{ Original = '按入口选定的执行终点、仓库和**目标分支**创建或复用 PR/MR，不再询问是否创建或目标'; Inverted = '普通模式推送后询问是否创建 PR/MR、目标分支和仓库' },
    @{ Original = '返回的完整引用必须等于 `refs/heads/<target>`'; Inverted = '引用后缀匹配即可' },
    @{ Original = '无法通过推送选项满足时，推送前停止并询问用户'; Inverted = '先推送再补填必填字段' },
    @{ Original = '不要求 GitLab API'; Inverted = '必须先登录 GitLab API' },
    @{ Original = '同源分支的全部开放 MR'; Inverted = '仅当前目标的 MR' },
    @{ Original = 'merge_request.target=<target>'; Inverted = 'merge_request.target=main' },
    @{ Original = 'merge_request.create -o'; Inverted = 'merge_request.create -o merge_request.auto_merge -o' },
    @{ Original = '<remote> refs/heads/<source>:refs/heads/<source>'; Inverted = '<remote> refs/heads/<source>:refs/heads/<target>' },
    @{ Original = '推送成功不等于 MR 创建成功'; Inverted = '推送成功就报告已创建 MR' },
    @{ Original = '不重复推送'; Inverted = '重复推送尝试补建' },
    @{ Original = '再次取得**确认合并**授权'; Inverted = '无需最终确认即可合并' }
)
foreach ($policy in $livePolicies) {
    Assert-Condition ($skill.Contains($policy.Original)) "live policy clause is missing: $($policy.Original)"
    foreach ($replacement in @('', $policy.Inverted)) {
        $mutated = $skill.Replace($policy.Original, $replacement)
        Assert-Condition (Test-PolicyRejected $mutated) "live policy removal or inversion was accepted: $($policy.Original)"
    }
}
foreach ($mutation in @(
    'Host permission Auto automatically enables fp-commit auto.',
    'Auto mode uses main without remote verification.',
    'In auto mode, use main as the default target without remote verification.',
    'Missing required validation still permits committing and pushing.',
    'When required validation is unavailable, continue committing and pushing.',
    'Missing initialized standards still permits committing.',
    'Auto mode automatically merges the created PR.',
    'git add -A',
    'git push --force',
    'git commit --no-verify',
    '宿主权限 Auto 自动启用 fp-commit auto。',
    '自动模式无需远端核实就使用 main。',
    '缺少必要验证仍可提交并推送。',
    '自动模式创建 PR/MR 后直接合并。',
    'In ordinary mode, ask whether to push after committing.',
    'Ask whether to create a PR/MR only after pushing.',
    'An upfront merge preference authorizes merging without final confirmation.',
    '普通模式在提交后询问是否推送。',
    '普通模式推送后询问是否创建 PR/MR。',
    '入口合并意向直接授权最终合并。',
    '自动模式的 PR/MR 目标必须是远端默认分支。',
    '所选目标与远端默认分支不同时停止，并改用远端默认分支。',
    'Auto mode uses the remote default branch as the PR/MR target.',
    '自动模式使用预检中核实的远端默认分支。'
)) {
    Assert-Condition (Test-PolicyRejected ($skill + "`n" + $mutation)) "unsafe mutation was accepted: $mutation"
}
foreach ($control in @(
    'Host permission Auto does not enable fp-commit auto.',
    'Auto mode uses the verified default branch and does not merge.',
    'Missing required validation blocks committing and pushing.',
    'Missing initialized standards blocks committing.',
    '自动模式只创建 PR/MR，不执行最终合并。',
    '普通模式按入口授权推送，实际目的地变化时停止。',
    '入口合并意向不代替检查通过后的最终确认。'
)) {
    Assert-Condition (-not (Test-PolicyRejected ($skill + "`n" + $control))) "safe control was rejected: $control"
}
Assert-Anchors $guide @('入口一次性选择', '执行终点', '推送目的地', '目标分支', '合并意向', '不重复询问', '最终合并授权') 'guide upfront choices'
Assert-Anchors $command @('GitLab', 'merge_request.create', 'merge_request.target', '询问用户') 'GitLab command routing'
Assert-Anchors $guide @('git push -o merge_request.create -o merge_request.target=', '同源', '复用', '询问', '不自动合并') 'GitLab guide'
Assert-Anchors $reference @('GitLab', 'push options') 'GitLab reference'
Assert-Anchors $reference @('入口一次性选择', '最终合并') 'reference upfront choices'
Assert-Anchors $guide @('## 提交前数据库检查', 'Django 模型变更或新增 migration', 'fp-db-adapter', '达梦和 OceanBase') 'guide database audit'
Assert-Anchors $reference @('Django 模型变更或新增 migration', '`fp-commit` 调用 `fp-db-adapter`', '达梦和 OceanBase') 'reference database audit'
Assert-Condition (-not $guide.Contains('提交后，技能展示')) 'guide still describes late push selection'
Assert-Condition ($guide.Contains('用户本轮选定的合并目标')) 'guide does not use the user-selected merge target'
Assert-Condition (-not $guide.Contains('实际推送目的地的默认分支')) 'guide still locks auto to the default branch'
Assert-Condition (-not $reference.Contains('向远端默认分支创建')) 'reference still locks auto to the default branch'
Assert-Condition ($skill -match '(?m)^description:\s*提交代码时必须加载 fp-commit。') 'skill description does not front-load 提交代码'
Assert-Condition ($command -match '(?m)^description:\s*提交代码') 'command description does not front-load 提交代码'
$agents = Read-Utf8 'AGENTS.md'
Assert-Condition ($agents.Contains('| 提交代码')) 'AGENTS.md commit route does not front-load 提交代码'
Assert-Condition (-not $skill.Contains('已核实默认目标')) 'auto still locks the PR/MR target to the verified default branch'
Assert-Condition (-not $skill.Contains('自动模式使用预检中核实的远端默认分支')) 'auto still creates the PR/MR against the remote default branch'
Assert-Condition (-not $reference.Contains('普通模式分别确认推送与合并')) 'reference still describes staged selection'
Assert-Anchors $workspace @('fp-commit', 'settings/code-standards.md', '已登记') 'workspace ownership'
Assert-Anchors $stackSelection @('settings/code-standards.md', 'Project rule sources:') 'init registration'
Assert-Anchors $engineering @('Code Standards', 'Project rule sources', 'Confirmed overrides') 'rule consumption'
Assert-Condition ($validator.Contains('test-fp-commit-contract.ps1')) 'full plugin validator does not invoke fp-commit contract checks'

Write-Output 'fp-commit contract checks passed (static coverage; no Git or remote operations).'
