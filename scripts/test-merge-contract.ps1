$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = Split-Path -Parent $PSScriptRoot

function Assert-Merge([bool]$Condition, [string]$Reason) {
    if (-not $Condition) { throw "fp-merge: $Reason" }
}

function Read-Contract([string]$RelativePath) {
    return [IO.File]::ReadAllText((Join-Path $root $RelativePath), [Text.Encoding]::UTF8)
}

function Assert-Sequence([string]$Text, [string[]]$Steps, [string]$Label) {
    $offset = 0
    foreach ($step in $Steps) {
        $index = $Text.IndexOf($step, $offset, [StringComparison]::Ordinal)
        Assert-Merge ($index -ge 0) "$Label missing or out of order: $step"
        $offset = $index + $step.Length
    }
}

# 固定参数同时用于校验说明和运行 Git。绝不执行从 Markdown 提取的任意文本。
$fetch = 'fetch --no-tags --no-recurse-submodules --refmap='
$checkout = 'checkout --no-guess --no-overwrite-ignore'
$ff = 'merge --ff-only --no-autostash --no-overwrite-ignore'
$pending = 'merge --no-ff --no-commit --no-autostash --no-overwrite-ignore'
$preview = 'merge-tree --write-tree --name-only --no-messages'
$skill = Read-Contract 'skills/fp-merge/SKILL.md'
$commit = Read-Contract 'skills/fp-commit/SKILL.md'
$command = Read-Contract 'commands/fp-merge.md'

function Assert-MergeRules([string]$Text) {
    Assert-Sequence $Text @('## 1. 分流', '## 2. 只预演', 'git --no-optional-locks status', '独立对象库', '仅授权快进', '停止', 'git commit-tree <tree> -p T -p S', '## 3. 执行') 'preview isolation'
    Assert-Sequence $Text @(
        '## 3. 执行', 'git worktree list', '脏工作区', 'git ls-files --others --ignored --exclude-standard',
        ('`git ' + $fetch + ' <远端> refs/heads/<源分支>`'), 'FETCH_HEAD', 'branch.<目标>.mergeOptions', '--squash',
        ('`git ' + $checkout + ' <目标短名> --`'), '快进更新目标', '快进前', '必要验证', 'git merge-base --is-ancestor', '已包含',
        ('`git ' + $ff + ' S`'), ('`git ' + $preview + ' T S`'), ('`git ' + $pending + ' S`')
    ) 'target and merge order'
    Assert-Sequence $Text @('不提交', '不移动目标', '待提交') 'stop before committing'
    Assert-Sequence $Text @('## 5. 恢复', 'MERGE_HEAD', 'git ls-files -u', '第 4 节', '重新验证', '不重复提交') 'resume state'
    Assert-Sequence $Text @('caller: fp-merge', 'git write-tree', '第一父为 `T`', '第二父为 `S`', '已审暂存树', '下一段') 'commit boundary'
    foreach ($rule in @('只用本地时不 fetch', '不自动 stash', '仅授权快进', '不跳过钩子', '不自动推送', '未验证', '实际结果')) {
        Assert-Merge ($Text.Contains($rule)) "missing guard: $rule"
    }
}

Assert-MergeRules $skill
$mutations = @('独立对象库', '不移动目标', '--no-overwrite-ignore', 'git ls-files -u', '已审暂存树', '不自动推送') | ForEach-Object {
    $skill.Replace($_, '')
}
$mutations += $skill.Replace('第一父为 `T`，第二父为 `S`', '第一父为 `S`，第二父为 `T`')
$mutations += $skill.Replace('--refmap=', '')
$mutations += $skill.Replace("$pending S", "$pending T")
$mutations += $skill.Replace("$preview T S", "$preview S T")
foreach ($mutation in $mutations) {
    $rejected = $false
    try { Assert-MergeRules $mutation } catch {
        if (-not $_.Exception.Message.StartsWith('fp-merge:')) { throw }
        $rejected = $true
    }
    Assert-Merge $rejected 'unsafe rule removal or reversed merge argument accepted'
}
Assert-Sequence $command @('skills/fp-merge/SKILL.md', '$ARGUMENTS', '只预演', '不提交', '不授权推送') 'command'
Assert-Sequence $commit @('caller: fp-merge', '仅本地', 'MERGE_HEAD', '同树', '双亲', 'git write-tree') 'local merge handoff'
Assert-Sequence $commit @('### 提交前数据库检查', '数据库专属补丁', '修改或删除', 'Git 基线', 'fp:fp-db-adapter') 'patch coverage'
Assert-Merge ((Read-Contract 'scripts/validate-plugin.ps1').Contains('test-merge-contract.ps1')) 'missing plugin validation entry'
Write-Output 'fp-merge instruction contract passed.'

# 所有合并、提交和本地传输都在一次性的仓库中完成。尤其不能继承调用者的索引或钩子。
$sandbox = Join-Path ([IO.Path]::GetTempPath()) ('fp-merge-' + [guid]::NewGuid().ToString('N'))
$repo = Join-Path $sandbox 'local repo'
$copy = Join-Path $sandbox 'preview'
$hooks = Join-Path $sandbox 'hooks'
$utf8 = New-Object Text.UTF8Encoding($false)
$gitExe = (Get-Command git -CommandType Application | Select-Object -First 1).Source
# 这些用例需要现代 merge-tree；旧版 Git 还可能忽略隔离用的 GIT_CONFIG_GLOBAL。
$gitVersion = & $gitExe --version
Assert-Merge ($gitVersion -match '^git version (\d+\.\d+)') 'cannot determine Git version'
Assert-Merge ([version]$Matches[1] -ge [version]'2.38') 'Git 2.38 or newer required for merge fixtures'
$gitEnv = @(Get-ChildItem Env: | Where-Object { $_.Name -like 'GIT_*' })

function Invoke-FixtureGit([string[]]$Arguments, [string]$At = $repo, [int[]]$Expected = @(0)) {
    $saved = $ErrorActionPreference
    try {
        # Windows PowerShell 把 Git 的正常 stderr 进度也包装成 ErrorRecord，按退出码判定。
        $ErrorActionPreference = 'Continue'
        $output = @(& $gitExe --no-optional-locks -C $At -c user.name=Fixture -c user.email=fixture@example.invalid `
            -c core.autocrlf=false -c "core.hooksPath=$hooks" -c gc.auto=0 `
            -c "core.excludesFile=$env:GIT_CONFIG_GLOBAL" -c "core.attributesFile=$env:GIT_CONFIG_GLOBAL" @Arguments 2>&1)
        $exitCode = $LASTEXITCODE
    } finally { $ErrorActionPreference = $saved }
    $text = $output -join "`n"
    Assert-Merge ($Expected -contains $exitCode) "git $Arguments returned $exitCode in $At : $text"
    return $text
}

function Save-FixtureChange([string]$Path, [string]$Value, [string]$Message) {
    [IO.File]::WriteAllText((Join-Path $repo $Path), "$Value`n", $utf8)
    $null = Invoke-FixtureGit @('add', '--', $Path)
    $null = Invoke-FixtureGit @('commit', '-qm', $Message)
    return Invoke-FixtureGit @('rev-parse', 'HEAD')
}

function Get-FixtureSnapshot {
    # 覆盖原仓库的工作文件、索引、日志、引用和对象，不能只比较 git status。
    return (@(Get-ChildItem -LiteralPath $repo -Force -File -Recurse | Sort-Object FullName | ForEach-Object {
        $_.FullName + '=' + (Get-FileHash -Algorithm SHA256 -LiteralPath $_.FullName).Hash
    }) -join "`n")
}

function Assert-Pending([string]$Target, [string]$Source) {
    Assert-Merge ((Invoke-FixtureGit @('rev-parse', 'HEAD')) -eq $Target) 'target moved before approval'
    Assert-Merge ((Invoke-FixtureGit @('rev-parse', 'MERGE_HEAD')) -eq $Source) 'pending source changed'
}

function Complete-FixtureMerge([string]$Target, [string]$Source, [string]$Tree) {
    Assert-Pending $Target $Source
    Assert-Merge (-not (Invoke-FixtureGit @('ls-files', '-u'))) 'unresolved index'
    $null = Invoke-FixtureGit @('diff', '--cached', '--check')
    Assert-Merge ((Invoke-FixtureGit @('write-tree')) -eq $Tree) 'stale review'
    $null = Invoke-FixtureGit @('commit', '-qm', 'reviewed merge')
    $actual = Invoke-FixtureGit @('log', '-1', '--format=%P %T')
    Assert-Merge ($actual -eq "$Target $Source $Tree") 'wrong parents or committed tree'
    Assert-Merge (-not (Invoke-FixtureGit @('status', '--porcelain'))) 'unexpected worktree changes'
    return Invoke-FixtureGit @('rev-parse', 'HEAD')
}

$null = New-Item -ItemType Directory -Path $sandbox
try {
    foreach ($item in $gitEnv) { Remove-Item -LiteralPath "Env:$($item.Name)" }
    $env:GIT_CONFIG_NOSYSTEM = '1'
    $env:GIT_ATTR_NOSYSTEM = '1'
    # 同一空文件覆盖全局配置、忽略与属性的默认位置，隔离用户的 XDG 设置。
    $env:GIT_CONFIG_GLOBAL = Join-Path $sandbox 'empty-config'
    $env:GIT_CEILING_DIRECTORIES = $sandbox
    $env:GIT_ALLOW_PROTOCOL = 'file'
    $env:GIT_TERMINAL_PROMPT = '0'
    $env:GIT_TEMPLATE_DIR = Join-Path $sandbox 'template'
    $null = New-Item -ItemType Directory -Path $repo, $hooks, $env:GIT_TEMPLATE_DIR
    [IO.File]::WriteAllText($env:GIT_CONFIG_GLOBAL, '', $utf8)
    $null = Invoke-FixtureGit @('init', '-q', '-b', 'base')
    [IO.File]::WriteAllText((Join-Path $repo '.gitignore'), "local.out`n", $utf8)
    $null = Invoke-FixtureGit @('add', '--', '.gitignore')
    $base = Save-FixtureChange 'note.txt' 'base' 'base'
    $null = Invoke-FixtureGit @('checkout', '-qb', 'release/old')
    $source = Save-FixtureChange 'incoming.txt' 'incoming' 'old'
    $null = Invoke-FixtureGit @('checkout', '-qb', 'release/next', $base)
    $target = Save-FixtureChange 'target.txt' 'target' 'next'
    $null = Invoke-FixtureGit @('branch', 'dev/topic', $base)
    $null = Invoke-FixtureGit @('checkout', '-qb', 'upstream', $base)
    $upstream = Save-FixtureChange 'personal.txt' 'keep' 'personal'
    $null = Invoke-FixtureGit @('update-ref', 'refs/remotes/origin/release/next', $target)

    # 两段都分叉。隔离副本中用双亲临时提交保留第一段历史，并比较两次真实合并的树。
    $before = Get-FixtureSnapshot
    $null = Invoke-FixtureGit @('clone', '-q', '--no-local', '--no-checkout', '--no-tags', $repo, $copy) -At $sandbox
    $firstTree = Invoke-FixtureGit ($preview.Split(' ') + @($target, $source)) -At $copy
    $simulated = Invoke-FixtureGit @('commit-tree', $firstTree, '-p', $target, '-p', $source, '-m', 'preview only') -At $copy
    $secondTree = Invoke-FixtureGit ($preview.Split(' ') + @($upstream, $simulated)) -At $copy
    Assert-Merge ((Get-FixtureSnapshot) -ceq $before) 'preview wrote to the original repository'
    Write-Output 'PASS isolated two-step preview preserves original files, refs, index and objects'

    # 远端使用本地副本。即使配置把抓取结果映射到目标分支，也只能更新 FETCH_HEAD。
    $null = Invoke-FixtureGit @('remote', 'add', 'fixture', $copy)
    $null = Invoke-FixtureGit @('config', '--replace-all', 'remote.fixture.fetch', '+refs/heads/upstream:refs/heads/release/next')
    $null = Invoke-FixtureGit ($fetch.Split(' ') + @('fixture', 'refs/heads/upstream'))
    Assert-Merge ((Invoke-FixtureGit @('rev-parse', 'FETCH_HEAD')) -eq $upstream) 'wrong fetch result'
    Assert-Merge ((Invoke-FixtureGit @('rev-parse', 'refs/heads/release/next')) -eq $target) 'fetch moved local target'
    Write-Output 'PASS explicit fetch ignores configured local branch destinations'

    $null = Invoke-FixtureGit ($checkout.Split(' ') + @('release/next', '--'))
    $null = Invoke-FixtureGit @('merge-base', '--is-ancestor', $target, $source) -Expected 1
    $null = Invoke-FixtureGit @('merge-base', '--is-ancestor', $source, $target) -Expected 1
    $null = Invoke-FixtureGit ($ff.Split(' ') + $source) -Expected 128
    Assert-Merge ((Invoke-FixtureGit @('rev-parse', 'HEAD')) -eq $target) 'ff-only moved a divergent target'
    $null = Invoke-FixtureGit @('rev-parse', '--verify', '--quiet', 'MERGE_HEAD') -Expected 1
    Write-Output 'PASS ff-only rejects divergent history without starting a merge'

    $null = Invoke-FixtureGit ($pending.Split(' ') + $source)
    $first = Complete-FixtureMerge $target $source $firstTree
    $null = Invoke-FixtureGit ($checkout.Split(' ') + @('dev/topic', '--'))
    $null = Invoke-FixtureGit ($ff.Split(' ') + $upstream)
    Assert-Merge ((Invoke-FixtureGit @('rev-parse', 'HEAD')) -eq $upstream) 'fast-forward did not use upstream'
    Assert-Merge ((Invoke-FixtureGit @('rev-parse', 'refs/heads/release/next')) -eq $first) 'updated the wrong target'
    Assert-Merge ((Invoke-FixtureGit @('rev-parse', 'refs/remotes/origin/release/next')) -eq $target) 'expected a stale remote-tracking ref'
    $null = Invoke-FixtureGit ($pending.Split(' ') + $first)
    $second = Complete-FixtureMerge $upstream $first $secondTree
    $null = Invoke-FixtureGit @('merge-base', '--is-ancestor', $source, $second)
    $null = Invoke-FixtureGit @('merge-base', '--is-ancestor', $second, $source) -Expected 1
    Assert-Merge ((Invoke-FixtureGit @('rev-parse', 'HEAD')) -eq $second) 'already included source moved target'
    Write-Output 'PASS target-first fast-forward, local result handoff, parent order, reviewed trees and ancestry'

    $null = Invoke-FixtureGit @('checkout', '-qb', 'inspect', $base)
    $null = Invoke-FixtureGit ($pending.Split(' ') + $source)
    Assert-Pending $base $source
    Assert-Merge ((Invoke-FixtureGit @('diff', '--cached', '--name-only')) -eq 'incoming.txt') 'no reviewable index'
    $null = Complete-FixtureMerge $base $source (Invoke-FixtureGit @('rev-parse', "$source^{tree}"))
    Write-Output 'PASS pause on fast-forwardable input, then authorized two-parent commit'

    $null = Invoke-FixtureGit @('checkout', '-qb', 'same-tree', $base)
    $same = Save-FixtureChange 'incoming.txt' 'incoming' 'independent history'
    $null = Invoke-FixtureGit ($pending.Split(' ') + $source)
    $null = Invoke-FixtureGit @('diff', '--cached', '--quiet')
    $null = Complete-FixtureMerge $same $source (Invoke-FixtureGit @('rev-parse', "$same^{tree}"))
    Write-Output 'PASS identical trees still join divergent histories without allowing empty ordinary commits'

    $null = Invoke-FixtureGit @('checkout', '-qb', 'conflict-source', $base)
    $conflictSource = Save-FixtureChange 'note.txt' 'source' 'change source'
    $null = Invoke-FixtureGit @('checkout', '-qb', 'conflict-target', $base)
    $conflictTarget = Save-FixtureChange 'note.txt' 'target' 'change target'
    $conflicts = Invoke-FixtureGit ($preview.Split(' ') + @($conflictTarget, $conflictSource)) -Expected 1
    Assert-Merge ($conflicts -match '(?m)^note\.txt$') 'preview missed the conflict path'
    $null = Invoke-FixtureGit ($pending.Split(' ') + $conflictSource) -Expected 1
    Assert-Pending $conflictTarget $conflictSource
    Assert-Merge ((Invoke-FixtureGit @('ls-files', '-u')) -match 'note\.txt') 'no conflict to resume'
    [IO.File]::WriteAllText((Join-Path $repo 'note.txt'), "target`nsource`n", $utf8)
    $null = Invoke-FixtureGit @('add', '--', 'note.txt')
    Assert-Pending $conflictTarget $conflictSource
    $reviewed = Invoke-FixtureGit @('write-tree')
    Write-Output 'PASS resume unresolved conflict and stop after staging without committing'

    # 第一次钩子只改工作文件并拒绝提交。仅核对暂存树会漏掉这次变化。
    $hook = Join-Path $hooks 'pre-commit'
    $body = @'
#!/bin/sh
if test ! -f .git/first-attempt; then
  : > .git/first-attempt
  printf 'hook\n' >>note.txt
  exit 1
fi
'@
    [IO.File]::WriteAllText($hook, ($body.Replace("`r", '') + "`n"), $utf8)
    if ([IO.Path]::DirectorySeparatorChar -eq '/') {
        & chmod +x $hook
        Assert-Merge ($LASTEXITCODE -eq 0) 'could not enable fixture hook'
    }
    $null = Invoke-FixtureGit @('commit', '-qm', 'first attempt') -Expected 1
    Assert-Pending $conflictTarget $conflictSource
    Assert-Merge ((Invoke-FixtureGit @('write-tree')) -eq $reviewed) 'fixture hook touched the index'
    Assert-Merge ((Invoke-FixtureGit @('diff', '--name-only')) -eq 'note.txt') 'missed hook rewrite'
    $null = Invoke-FixtureGit @('add', '--', 'note.txt')
    $updated = Invoke-FixtureGit @('write-tree')
    Assert-Merge ($updated -ne $reviewed) 'old review still matches'
    $null = Complete-FixtureMerge $conflictTarget $conflictSource $updated
    Assert-Merge ((Invoke-FixtureGit @('show', 'HEAD:note.txt')) -eq "target`nsource`nhook") 'lost conflict resolution or hook changes'
    Write-Output 'PASS hook failure preserves merge state and retry records the new snapshot'

    $null = Invoke-FixtureGit @('checkout', '-qb', 'has-output', $base)
    $ignored = Join-Path $repo 'local.out'
    [IO.File]::WriteAllText($ignored, "tracked`n", $utf8)
    $null = Invoke-FixtureGit @('add', '-f', '--', 'local.out')
    $null = Invoke-FixtureGit @('commit', '-qm', 'tracked upstream file')
    $incoming = Invoke-FixtureGit @('rev-parse', 'HEAD')
    $null = Invoke-FixtureGit @('checkout', '-q', 'base')
    [IO.File]::WriteAllText($ignored, "personal`n", $utf8)
    Assert-Merge (-not (Invoke-FixtureGit @('status', '--porcelain'))) 'ignored file should be hidden by normal status'
    Assert-Merge ((Invoke-FixtureGit @('ls-files', '--others', '--ignored', '--exclude-standard')) -eq 'local.out') 'ignored-path preflight missed the collision'
    $null = Invoke-FixtureGit ($checkout.Split(' ') + @('has-output', '--')) -Expected @(1, 128)
    $null = Invoke-FixtureGit ($ff.Split(' ') + $incoming) -Expected @(1, 128)
    Assert-Merge ((Invoke-FixtureGit @('symbolic-ref', 'HEAD')) -eq 'refs/heads/base') 'checkout changed the active branch'
    Assert-Merge ((Invoke-FixtureGit @('rev-parse', 'HEAD')) -eq $base) 'fast-forward changed the target'
    Assert-Merge ([IO.File]::ReadAllText($ignored) -ceq "personal`n") 'ignored file overwritten'
    Write-Output 'PASS ignored file protected on checkout and fast-forward'

    $note = Join-Path $repo 'note.txt'
    [IO.File]::WriteAllText($note, "staged`n", $utf8)
    $null = Invoke-FixtureGit @('add', '--', 'note.txt')
    [IO.File]::AppendAllText($note, "unstaged`n", $utf8)
    [IO.File]::WriteAllText((Join-Path $repo 'personal.txt'), 'untracked', $utf8)
    $dirty = Get-FixtureSnapshot
    $state = Invoke-FixtureGit @('status', '--short', '--branch', '--untracked-files=all')
    Assert-Merge ($state.Contains('MM note.txt') -and $state.Contains('?? personal.txt')) 'dirty preflight lost work'
    Assert-Merge ((Get-FixtureSnapshot) -ceq $dirty) 'preflight changed the dirty worktree or index'
    Write-Output 'PASS staged, unstaged and untracked changes survive read-only preflight'
    Write-Output 'fp-merge Git fixtures passed (local Git behavior, no agent or external service).'
} finally {
    foreach ($item in @(Get-ChildItem Env: | Where-Object { $_.Name -like 'GIT_*' })) {
        Remove-Item -LiteralPath "Env:$($item.Name)"
    }
    foreach ($item in $gitEnv) { [Environment]::SetEnvironmentVariable($item.Name, $item.Value, 'Process') }
    Remove-Item -LiteralPath $sandbox -Recurse -Force
}
