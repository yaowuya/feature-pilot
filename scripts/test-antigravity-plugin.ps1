<#
.SYNOPSIS
Checks Antigravity package discovery and isolated sync-wrapper delegation.
.DESCRIPTION
Uses a recording installer stub and a failing validator in a temporary plugin
root. No real installer or user runtime configuration is accessed.
#>
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = Split-Path -Parent $PSScriptRoot
$utf8 = New-Object Text.UTF8Encoding($false)

function Assert-Condition([bool]$Condition, [string]$Message) {
    if (-not $Condition) { throw "Antigravity plugin validation failed: $Message" }
}

function Expect-Failure([scriptblock]$Action, [string]$Message) {
    # Match the intended precondition failure, not an unrelated fixture error.
    $failure = $null
    try { & $Action | Out-Null } catch { $failure = $_ }
    Assert-Condition ($null -ne $failure) "expected rejection: $Message"
    Assert-Condition ($failure.Exception.Message.Contains($Message)) "unexpected rejection: $($failure.Exception.Message)"
}

$manifest = [IO.File]::ReadAllText((Join-Path $root '.antigravity-plugin/plugin.json'), $utf8) | ConvertFrom-Json
$claude = [IO.File]::ReadAllText((Join-Path $root '.claude-plugin/plugin.json'), $utf8) | ConvertFrom-Json
Assert-Condition ($manifest.name -eq $claude.name -and $manifest.version -eq $claude.version) 'Antigravity and Claude identities differ'
Assert-Condition (-not [string]::IsNullOrWhiteSpace([string]$manifest.description)) 'Antigravity manifest description is empty'
Assert-Condition ($manifest.logo -eq 'assets/logo.svg') 'Antigravity manifest logo must point to assets/logo.svg'
Assert-Condition (Test-Path -LiteralPath (Join-Path $root 'assets/logo.svg') -PathType Leaf) 'assets/logo.svg is missing'
Assert-Condition ($manifest.suggestedPrompts -is [array] -and $manifest.suggestedPrompts.Count -eq 3) 'Antigravity manifest should declare 3 suggestedPrompts'

$skillsRoot = Join-Path $root 'skills'
$rulesFile = Join-Path $root 'rules/AGENTS.md'
Assert-Condition (Test-Path -LiteralPath $skillsRoot -PathType Container) 'skills directory is missing'
Assert-Condition (Test-Path -LiteralPath $rulesFile -PathType Leaf) 'rules/AGENTS.md is missing'
$skills = @(Get-ChildItem -LiteralPath $skillsRoot -Directory | Where-Object {
    Test-Path -LiteralPath (Join-Path $_.FullName 'SKILL.md') -PathType Leaf
})
Assert-Condition ($skills.Count -gt 0) 'skills directory contains no skills'
Assert-Condition (Test-Path -LiteralPath (Join-Path $skillsRoot '_shared/workspace-rules.md') -PathType Leaf) 'shared workspace contract is missing'
Assert-Condition (Test-Path -LiteralPath (Join-Path $skillsRoot '_shared/engineering-quality.md') -PathType Leaf) 'shared engineering contract is missing'
Assert-Condition (Test-Path -LiteralPath (Join-Path $skillsRoot '_shared/ub-mode.md') -PathType Leaf) 'shared ub-mode contract is missing'

$rulesText = [IO.File]::ReadAllText($rulesFile, $utf8)
Assert-Condition ($rulesText -notmatch '\A---(?:\r?\n)') 'rules/AGENTS.md must not contain YAML frontmatter'
Assert-Condition ([System.Text.Encoding]::UTF8.GetByteCount($rulesText) -le 24000) 'rules/AGENTS.md exceeds 24,000-byte per-file limit'
foreach ($anchor in @('24,000', 'read_file', '${CLAUDE_PLUGIN_ROOT}', 'skills/_shared/workspace-rules.md', 'define_subagent', 'ask_question')) {
    Assert-Condition ($rulesText.Contains($anchor)) "rules/AGENTS.md is missing Antigravity adapter anchor: $anchor"
}

$workspaceText = [IO.File]::ReadAllText((Join-Path $skillsRoot '_shared/workspace-rules.md'), $utf8)
Assert-Condition ($workspaceText.Contains('### Antigravity loading adapter')) 'workspace-rules.md is missing ### Antigravity loading adapter'

$agyCmd = Get-Command agy -ErrorAction SilentlyContinue
if ($agyCmd) {
    $previousErrorAction = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        $agyJson = (& $agyCmd.Source plugin validate $root --json 2>$null) -join "`n"
        $agyExit = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $previousErrorAction
    }
    Assert-Condition ($agyExit -eq 0) "agy plugin validate failed with exit code $agyExit"
    $agyReport = $agyJson | ConvertFrom-Json
    Assert-Condition ($agyReport.manifest -eq '.antigravity-plugin/plugin.json') "agy did not resolve .antigravity-plugin/plugin.json: $($agyReport.manifest)"
    Assert-Condition ($agyReport.components.rules -eq 1) "agy expected 1 rule component, found $($agyReport.components.rules)"
    Assert-Condition ($agyReport.components.skills -eq $skills.Count) "agy expected $($skills.Count) skills, found $($agyReport.components.skills)"
}

$wrapper = Join-Path $root '.agents/skills/sync-plugin-runtimes/scripts/sync-plugin-runtimes.ps1'
$tempParent = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd([char[]]'\/')
# Exercise non-ASCII paths even when the user's temporary directory is ASCII-only.
$fixtureName = 'fp-agy-wrapper-' + [char]0x6D4B + [char]0x8BD5 + '-' + [guid]::NewGuid().ToString('N')
$fixtureRoot = [IO.Path]::GetFullPath((Join-Path $tempParent $fixtureName))
Assert-Condition ((Split-Path -Parent $fixtureRoot) -eq $tempParent) 'unsafe temporary fixture root'
$fixtureScripts = [IO.Path]::GetFullPath((Join-Path $fixtureRoot 'scripts'))
$agyFixture = [IO.Path]::GetFullPath((Join-Path $fixtureRoot 'antigravity home'))
foreach ($path in @($fixtureScripts, $agyFixture)) {
    Assert-Condition ($path.StartsWith($fixtureRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) 'fixture path escaped temporary root'
}

try {
    [IO.Directory]::CreateDirectory($fixtureScripts) | Out-Null
    # Any fall-through into legacy runtime validation fails before user discovery.
    [IO.File]::WriteAllText((Join-Path $fixtureScripts 'validate-plugin.ps1'), "throw 'Unexpected full-repository validation.'", $utf8)
    $stub = @'
param([string]$PluginRoot, [string]$AntigravityHome, [switch]$VerifyOnly)
$record = [ordered]@{
    PluginRoot = $PluginRoot
    AntigravityHome = $AntigravityHome
    AntigravityHomeBound = $PSBoundParameters.ContainsKey('AntigravityHome')
    VerifyOnly = [bool]$VerifyOnly
}
$line = ($record | ConvertTo-Json -Compress) + [Environment]::NewLine
[IO.File]::AppendAllText((Join-Path $PSScriptRoot 'calls.jsonl'), $line, (New-Object Text.UTF8Encoding($false)))
'@
    [IO.File]::WriteAllText((Join-Path $fixtureScripts 'install-antigravity-plugin.ps1'), $stub, $utf8)

    # Exercise both switch values and both optional-home cases through the real wrapper.
    foreach ($verify in @($false, $true)) {
        foreach ($customHome in @($false, $true)) {
            $arguments = @{ PluginRoot = $fixtureRoot; AntigravityOnly = $true }
            if ($verify) { $arguments.VerifyOnly = $true }
            if ($customHome) { $arguments.AntigravityHome = $agyFixture }
            & $wrapper @arguments | Out-Null
            $records = @(Get-Content -LiteralPath (Join-Path $fixtureScripts 'calls.jsonl') -Encoding UTF8 | ForEach-Object { $_ | ConvertFrom-Json })
            $record = $records[-1]
            Assert-Condition ($record.PluginRoot -eq $fixtureRoot) 'PluginRoot was not forwarded'
            Assert-Condition ($record.VerifyOnly -eq $verify) 'VerifyOnly was not forwarded'
            Assert-Condition ($record.AntigravityHomeBound -eq $customHome) 'AntigravityHome binding changed'
            if ($customHome) {
                Assert-Condition ($record.AntigravityHome -eq $agyFixture) 'AntigravityHome was not forwarded'
            } else {
                Assert-Condition ([string]::IsNullOrEmpty($record.AntigravityHome)) 'wrapper supplied an unexpected default AntigravityHome'
            }
        }
    }
    Expect-Failure { & $wrapper -PluginRoot $fixtureRoot -AntigravityOnly -ClaudeOnly } '-AntigravityOnly is mutually exclusive with -ClaudeOnly and -CursorOnly.'
    Expect-Failure { & $wrapper -PluginRoot $fixtureRoot -AntigravityOnly -CursorOnly } '-AntigravityOnly is mutually exclusive with -ClaudeOnly and -CursorOnly.'
    Expect-Failure { & $wrapper -PluginRoot $fixtureRoot -AntigravityHome $agyFixture } '-AntigravityHome requires -AntigravityOnly.'
    $calls = @(Get-Content -LiteralPath (Join-Path $fixtureScripts 'calls.jsonl') -Encoding UTF8)
    Assert-Condition ($calls.Count -eq 4) 'invalid arguments reached the installer, or delegation did not happen exactly once'
    Assert-Condition (-not (Test-Path -LiteralPath $agyFixture)) 'wrapper created a runtime home instead of delegating'
} finally {
    # Delete only this run's exact temporary root, never a caller-provided directory.
    $cleanup = [IO.Path]::GetFullPath($fixtureRoot)
    Assert-Condition ((Split-Path -Parent $cleanup) -eq $tempParent -and (Split-Path -Leaf $cleanup) -eq $fixtureName) 'unsafe fixture cleanup path'
    if (Test-Path -LiteralPath $cleanup) { Remove-Item -LiteralPath $cleanup -Recurse -Force }
}

Write-Output 'Antigravity plugin structure and wrapper delegation validation passed.'
