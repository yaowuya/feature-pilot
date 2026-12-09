$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$skillRoot = Join-Path (Split-Path -Parent $PSScriptRoot) 'skills/fp-db-adapter'
$entry = [IO.File]::ReadAllText((Join-Path $skillRoot 'SKILL.md'))
$matrix = [IO.File]::ReadAllText((Join-Path $skillRoot 'references/adaptation-scope.md'))
$checklist = [IO.File]::ReadAllText((Join-Path $skillRoot 'references/compatibility-checklist.md'))
$autoops = [IO.File]::ReadAllText((Join-Path $skillRoot 'references/autoops-patterns.md'))
$failures = [Collections.Generic.List[string]]::new()

function Assert-Contract([bool]$condition, [string]$message) {
    if (-not $condition) { $failures.Add($message) }
}

# 检查已有编号，允许今后增加检查项。
$checkIds = @([regex]::Matches($matrix, '(?m)^- \*\*(\d+\.\d+) ') | ForEach-Object { $_.Groups[1].Value })
$groupSizes = @(5, 5, 5, 6, 5, 8, 6, 5, 6, 7)
for ($group = 1; $group -le $groupSizes.Count; $group++) {
    foreach ($item in 1..$groupSizes[$group - 1]) {
        Assert-Contract ($checkIds -contains "$group.$item") "Missing matrix check $group.$item"
    }
}
foreach ($status in @('已适配，跳过', '需要适配', '待验证', '不适用，跳过', '无法判断')) {
    Assert-Contract ($entry.Contains("[$status]")) "Missing audit status: $status"
}
$sections = @([regex]::Matches($entry, '(?m)^### ([1-7])\. ') | ForEach-Object { $_.Groups[1].Value })
Assert-Contract (($sections -join '') -eq '1234567' -and $entry.Contains('`A1`') -and $entry.Contains('`V1`') -and $entry.Contains('`Q1`')) 'Approval sections or issue identifiers changed'
$levels = @([regex]::Matches($checklist, '(?m)^- \*\*(L\d+)\*\*') | ForEach-Object { $_.Groups[1].Value })
Assert-Contract (($levels -join ',') -eq 'L1,L2,L3,L4,L5,L6') 'Missing or reordered verification levels'
$dependency = [regex]::Match($matrix, '(?m)^- \*\*2\.2 .+$').Value
Assert-Contract ($dependency.Contains('[不适用，跳过]') -and $dependency.Contains('autoops-patterns.md')) 'Generic Django must be able to skip the cw-specific version choice in check 2.2'
Assert-Contract ($autoops.Contains('cw-cornerstone==0.7.2') -and $autoops.Contains('from cw_cornerstone.django.migrations.operations.fields import CloneField') -and $autoops.Contains('CharField(max_length >= 2000)')) 'AutoOps must retain its dependency default and both new- and existing-column migration paths'
$existingField = [regex]::Match($checklist, '(?m)^- 存量字段转长文本：.+$').Value
Assert-Contract ($existingField.Contains('CloneField') -and $existingField.Contains('项目已验证') -and $existingField.Contains('[待验证]')) 'Existing-column conversion must cover both an established cw adapter and a generic project without a verified operation'
Assert-Contract ($existingField -match '已确认[^。]*直接 `AlterField`[^。]*\[需要适配\]') 'A known incompatible direct AlterField must not be treated as a waiver-eligible verification gap'
$referenceRoutes = [regex]::Match($entry, '(?s)## 扫描与参考路由(.*?)## 固定检查状态').Groups[1].Value
$versionRoute = '已采用或用户明确选择 `cw-cornerstone`'
Assert-Contract ($referenceRoutes.Contains($versionRoute) -and $referenceRoutes.Contains('“已知依赖”') -and $autoops.Contains($versionRoute)) 'An explicitly selected component must have a version-audit route without enabling AutoOps platform rules'
$summary = [regex]::Match($entry, '(?s)### 2\. 适配结论(.*?)### 3\.').Groups[1].Value
Assert-Contract ($summary.Contains('逐库') -and $summary.Contains('全新') -and $summary.Contains('增量') -and $summary.Contains('[无法判断]')) 'Approval summary must preserve a separate adaptation type or an unknown result for each database'
Assert-Contract ($checklist -notmatch '(?m)^[^\r\n]*python manage\.py migrate [^\r\n]*<app_label>') 'A Bash migration example treats the app placeholder as shell redirection'
Assert-Contract ($checklist -match 'L3[^\r\n]*全新[^\r\n]*空库' -and $checklist -match 'L4[^\r\n]*增量[^\r\n]*存量库' -and $entry.Contains('未做目标库实连验证')) 'Fresh, incremental and unconnected databases must retain distinct validation outcomes'

# 提交联动只授权审计，独立调用仍须确认完整适配方案。
$commitAudit = [regex]::Match($entry, '(?s)## 提交前只读审计(.*?)## 不可跳过的两阶段门禁').Groups[1].Value
foreach ($anchor in @('`caller: fp-commit`', '`mode: commit-audit`', '`database-scope: all`', '最终暂存快照', '达梦和 OceanBase 分别', '未做目标库实连验证', '适配实施须等待用户明确确认当前完整方案')) {
    Assert-Contract ($commitAudit.Contains($anchor)) "Commit audit does not preserve its scoped handoff: $anchor"
}
Assert-Contract ($entry.Contains('只有用户看到当前完整方案后明确确认，才能进入阶段二')) 'Standalone database adaptation lost its approval gate'

# 从用户会复制的示例中取命令，防止测试里的另一份搜索表达式掩盖文档回归。
$searchBlock = [regex]::Match($checklist, '(?s)## 建议搜索\s+```bash\s+(.*?)```').Groups[1].Value
$commands = @($searchBlock -split '\r?\n' | Where-Object { $_.StartsWith('rg -n ') -and $_.Contains(' -g ') })
Assert-Contract ($commands.Count -eq 2) 'Expected migration-operation and SQL searches'
foreach ($command in $commands) {
    Assert-Contract ($command.Contains('**/migrations/*.py')) 'A migration search can miss nested Django apps'
}

# 只执行参数均为字面量的 rg 示例；引号失效时让测试报错，避免 shell 展开文档内容。
$literalSearches = @($commands | Where-Object { $_ -cmatch "^rg -n '[^']+' \. (?:-g '[^']+' ?)+$" })
Assert-Contract ($literalSearches.Count -eq $commands.Count) 'Use shell-literal regex and glob arguments in documented searches'

$bash = Get-Command bash -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
$canRunSearch = $false
if ($bash) {
    & $bash.Source -c 'command -v rg' > $null
    $canRunSearch = $LASTEXITCODE -eq 0
}
if ($canRunSearch) {
    $fixture = [IO.Directory]::CreateDirectory((Join-Path ([IO.Path]::GetTempPath()) ('fp-db-scan-' + [guid]::NewGuid()))).FullName
    Push-Location -LiteralPath $fixture
    try {
        $files = @('billing/migrations/0001_initial.py', 'apps/orders/migrations/0001_initial.py', 'migrate_patch/patches/dameng/orders/0001_initial.py')
        $unrelated = 'apps/orders/views.py'
        $sqlLine = 'query = "SELECT `label` FROM orders"'
        $operationLine = 'operations = [migrations.RunSQL(query)]'
        foreach ($file in ($files + $unrelated)) {
            $path = Join-Path $fixture $file
            [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($path))
            [IO.File]::WriteAllLines($path, @($sqlLine, $operationLine))
        }
        foreach ($command in $literalSearches) {
            # 用 ripgrep 默认输出格式校验路径与行号，不继承个人显示设置。
            [IO.File]::WriteAllText((Join-Path $fixture 'search.sh'), "unset RIPGREP_CONFIG_PATH`n$command`n")
            $output = (& $bash.Source ./search.sh) -join "`n"
            Assert-Contract ($LASTEXITCODE -eq 0) "Documented search failed: $command"
            $normalizedOutput = $output.Replace('\', '/')
            $hit = if ($command -eq $commands[0]) { "2:$operationLine" } else { "1:$sqlLine" }
            foreach ($file in $files) { Assert-Contract ($normalizedOutput.Contains("${file}:$hit")) "Documented search missed $file ($hit)" }
            Assert-Contract (-not $normalizedOutput.Contains($unrelated)) 'Migration search included an unrelated source file'
        }
    } finally {
        Pop-Location
        [IO.Directory]::Delete($fixture, $true)
    }
    Write-Output 'Ran documented migration searches against the Django fixture.'
} else {
    Write-Output 'SKIP live migration searches: Bash with ripgrep is unavailable.'
}

if ($failures.Count) { throw ($failures -join "`n") }
Write-Output 'fp-db-adapter contract passed.'
