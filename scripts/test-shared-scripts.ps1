$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$root = Split-Path -Parent $PSScriptRoot
$scriptsRoot = Join-Path $root 'skills\_shared\scripts'
$cliPath = Join-Path $scriptsRoot 'fp.mjs'

function Assert-Condition([bool]$condition, [string]$message) {
    if (-not $condition) {
        throw "Shared scripts validation failed: $message"
    }
}

# 1. Verify Node.js runtime >= 18
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
Assert-Condition ($null -ne $nodeCmd) 'Node.js executable is required to validate skills/_shared/scripts'
$nodeVersionRaw = (& node --version).Trim()
Assert-Condition ($nodeVersionRaw -match '^v(\d+)\.') "Unexpected Node.js version output: $nodeVersionRaw"
Assert-Condition ([int]$matches[1] -ge 18) "Node.js >= 18 is required; found $nodeVersionRaw"

# 2. Verify all required CLI, library, and test files exist
$requiredFiles = @(
    'fp.mjs'
    'lib\common.mjs'
    'lib\artifact.mjs'
    'lib\gate.mjs'
    'lib\review.mjs'
    'lib\git.mjs'
    'lib\workspace.mjs'
    'lib\prototype.mjs'
    'lib\ui-verify.mjs'
    'lib\ledger.mjs'
    'tests\common.test.mjs'
    'tests\artifact.test.mjs'
    'tests\gate.test.mjs'
    'tests\review.test.mjs'
    'tests\git.test.mjs'
    'tests\workspace.test.mjs'
    'tests\prototype.test.mjs'
    'tests\ui-verify.test.mjs'
    'tests\ledger.test.mjs'
)
foreach ($rel in $requiredFiles) {
    $full = Join-Path $scriptsRoot $rel
    Assert-Condition (Test-Path -LiteralPath $full -PathType Leaf) "Missing shared script file: skills/_shared/scripts/$($rel.Replace('\', '/'))"
}

# 3. Verify zero hardcoded machine paths and zero third-party imports in runtime .mjs files
$runtimeFiles = @(Get-ChildItem -LiteralPath $scriptsRoot -Filter '*.mjs' -Recurse -File | Where-Object {
    $_.FullName -notlike '*\tests\*'
})
foreach ($file in $runtimeFiles) {
    $content = [IO.File]::ReadAllText($file.FullName, [Text.Encoding]::UTF8)
    Assert-Condition (-not ($content -match '(?i)C:\\Users\\Lenovo|D:\\01-code\\feature-pilot')) "Machine-specific path found in $($file.Name)"
    foreach ($importMatch in [regex]::Matches($content, '(?m)^\s*import\s+.*?\s+from\s+[''"](?<spec>[^''"]+)[''"]')) {
        $spec = $importMatch.Groups['spec'].Value
        Assert-Condition ($spec.StartsWith('node:') -or $spec.StartsWith('./') -or $spec.StartsWith('../')) "Non-builtin external import '$spec' is forbidden in zero-dependency script $($file.Name)"
    }
}

# 4. Run Node.js unit test suite
$testFiles = @(Get-ChildItem -LiteralPath (Join-Path $scriptsRoot 'tests') -Filter '*.test.mjs' -File | Sort-Object Name | ForEach-Object { $_.FullName })
Assert-Condition ($testFiles.Count -ge 9) "Expected at least 9 Node test files, found $($testFiles.Count)"
& node --test @testFiles
Assert-Condition ($LASTEXITCODE -eq 0) "Node.js unit test suite failed with exit code $LASTEXITCODE"

# 5. CLI smoke tests (JSON contract & exit codes)
$versionRaw = (& node $cliPath --version) -join "`n"
Assert-Condition ($LASTEXITCODE -eq 0) 'fp.mjs --version failed'
$versionJson = $versionRaw | ConvertFrom-Json
Assert-Condition ($versionJson.ok -eq $true -and $versionJson.status -eq 'ok') 'fp.mjs --version returned unexpected envelope'
Assert-Condition ($versionJson.data.version -eq '1.0.0' -and -not [string]::IsNullOrWhiteSpace([string]$versionJson.data.node)) "Unexpected CLI version payload: $versionRaw"

$helpRaw = (& node $cliPath --help) -join "`n"
Assert-Condition ($LASTEXITCODE -eq 0) 'fp.mjs --help failed'
$helpJson = $helpRaw | ConvertFrom-Json
Assert-Condition ($helpJson.ok -eq $true) 'fp.mjs --help returned non-ok envelope'
$domainNames = @($helpJson.data.domains.PSObject.Properties.Name)
foreach ($domain in @('artifact', 'gate', 'review', 'git', 'workspace', 'prototype', 'ui-verify', 'ledger')) {
    Assert-Condition ($domainNames -contains $domain) "fp.mjs --help missing domain: $domain"
}

$decisionRaw = (& node $cliPath review visual-decision --planned true --core-trustworthy true --verdict PASS --attempt 1 --cosmetic false) -join "`n"
Assert-Condition ($LASTEXITCODE -eq 0) 'fp.mjs review visual-decision failed'
$decisionJson = $decisionRaw | ConvertFrom-Json
Assert-Condition ($decisionJson.data.ruleId -eq 'VISUAL_PASS' -and $decisionJson.data.combinedPassEligible -eq $true) 'fp.mjs review visual-decision returned unexpected rule'

$probeRaw = (& node $cliPath workspace env-probe --root $root --check all) -join "`n"
Assert-Condition ($LASTEXITCODE -eq 0) 'fp.mjs workspace env-probe failed'
$probeJson = $probeRaw | ConvertFrom-Json
Assert-Condition ($probeJson.ok -eq $true -and $null -ne $probeJson.data.codegraph -and $null -ne $probeJson.data.browser -and $null -ne $probeJson.data.coverage) 'fp.mjs workspace env-probe returned incomplete probe data'

# Missing change directory must fail with non-zero exit code and structured JSON
$missingChange = Join-Path $root 'fp-docs\changes\__nonexistent_shared_scripts_smoke__'
$missingRaw = (& node $cliPath artifact validate --change $missingChange --mode Consumer 2>$null) -join "`n"
Assert-Condition ($LASTEXITCODE -in @(1, 2)) "Expected exit code 1 or 2 for missing change dir, got $LASTEXITCODE"
$missingJson = $missingRaw | ConvertFrom-Json
Assert-Condition ($missingJson.ok -eq $false) 'Expected ok=false for missing change dir'

# 6. Multi-runtime packaging verification (Cursor & Antigravity isolated installs + DSH skills root check)
$tempPkgRoot = Join-Path ([IO.Path]::GetFullPath([IO.Path]::GetTempPath())) ('fp-shared-scripts-pkg-' + [guid]::NewGuid().ToString('N'))
try {
    $cursorHome = Join-Path $tempPkgRoot 'cursor-home'
    $agyHome = Join-Path $tempPkgRoot 'agy-home'

    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $root 'scripts\install-cursor-plugin.ps1') -PluginRoot $root -CursorHome $cursorHome | Out-Null
    Assert-Condition ($LASTEXITCODE -eq 0) 'Cursor installer failed to package shared scripts'
    $cursorCli = Join-Path $cursorHome 'plugins\local\fp\skills\_shared\scripts\fp.mjs'
    Assert-Condition (Test-Path -LiteralPath $cursorCli -PathType Leaf) 'Cursor package is missing skills/_shared/scripts/fp.mjs'
    $cursorVer = (& node $cursorCli --version) -join "`n"
    Assert-Condition ($LASTEXITCODE -eq 0 -and ($cursorVer | ConvertFrom-Json).ok -eq $true) 'Packaged Cursor fp.mjs failed to execute'

    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $root 'scripts\install-antigravity-plugin.ps1') -PluginRoot $root -AntigravityHome $agyHome | Out-Null
    Assert-Condition ($LASTEXITCODE -eq 0) 'Antigravity installer failed to package shared scripts'
    $agyCli = Join-Path $agyHome 'plugins\fp\skills\_shared\scripts\fp.mjs'
    Assert-Condition (Test-Path -LiteralPath $agyCli -PathType Leaf) 'Antigravity package is missing skills/_shared/scripts/fp.mjs'
    $agyVer = (& node $agyCli --version) -join "`n"
    Assert-Condition ($LASTEXITCODE -eq 0 -and ($agyVer | ConvertFrom-Json).ok -eq $true) 'Packaged Antigravity fp.mjs failed to execute'
} finally {
    if (Test-Path -LiteralPath $tempPkgRoot) {
        Remove-Item -LiteralPath $tempPkgRoot -Recurse -Force -ErrorAction SilentlyContinue
    }
}

$syncScript = [IO.File]::ReadAllText((Join-Path $root '.agents\skills\sync-plugin-runtimes\scripts\sync-plugin-runtimes.ps1'), [Text.Encoding]::UTF8)
Assert-Condition ($syncScript.Contains("Join-Path `$repositoryRoot 'skills'")) 'Runtime sync script no longer copies skills/ root (which delivers skills/_shared/scripts/ to DSH)'

Write-Output "Shared scripts validation passed ($($testFiles.Count) test suites, CLI smoke checks, Cursor/Antigravity packaging verified)."
