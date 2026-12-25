param(
    [Parameter(Mandatory = $true)][string]$ProjectRoot,
    [Parameter(Mandatory = $true)][string]$PrototypePath,
    [switch]$CheckFreshness
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

function Require([bool]$condition, [string]$message) {
    if (-not $condition) { throw "Prototype validation failed: $message" }
}

Require (Test-Path -LiteralPath $ProjectRoot -PathType Container) 'missing project root'
$resolvedProject = Resolve-Path -LiteralPath $ProjectRoot
Require ($resolvedProject.Provider.Name -eq 'FileSystem') 'project root must be a filesystem directory'
$project = [IO.Path]::GetFullPath($resolvedProject.ProviderPath)

$fpCli = Join-Path (Split-Path -Parent $PSScriptRoot) 'skills\_shared\scripts\fp.mjs'
Require (Test-Path -LiteralPath $fpCli -PathType Leaf) "missing shared CLI: $fpCli"

$argsList = @($fpCli, 'prototype', 'validate', '--root', $project, '--path', $PrototypePath)
if ($CheckFreshness) { $argsList += '--check-freshness' }

$prev = $ErrorActionPreference
try {
    $ErrorActionPreference = 'Continue'
    $raw = & node @argsList 2>&1
    $exitCode = $LASTEXITCODE
} finally {
    $ErrorActionPreference = $prev
}
$text = ($raw | ForEach-Object { $_.ToString() }) -join "`n"
$parsed = $null
try { $parsed = $text | ConvertFrom-Json } catch { }

if ($exitCode -ne 0) {
    $msg = if ($parsed -and $parsed.errors -and $parsed.errors.Count -gt 0) {
        [string]$parsed.errors[0]
    } elseif ($parsed -and $parsed.summary) {
        [string]$parsed.summary
    } else {
        $text.Trim()
    }
    if ($msg -like 'Prototype validation failed:*') { throw $msg }
    throw "Prototype validation failed: $msg"
}

Write-Output ([string]$parsed.summary)
