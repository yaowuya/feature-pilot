param(
    [Parameter(Mandatory)] [string]$ChangePath,
    [ValidateSet('Producer', 'Consumer')] [string]$Mode = 'Producer'
)

$ErrorActionPreference = 'Stop'

try {
    if (-not (Test-Path -LiteralPath $ChangePath -PathType Container)) {
        throw "change directory does not exist: $ChangePath"
    }
    $resolved = (Resolve-Path -LiteralPath $ChangePath).ProviderPath
    $fpCli = Join-Path (Split-Path -Parent $PSScriptRoot) 'skills\_shared\scripts\fp.mjs'
    if (-not (Test-Path -LiteralPath $fpCli -PathType Leaf)) {
        throw "missing shared CLI: $fpCli"
    }
    $prev = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        $raw = & node $fpCli artifact validate --change $resolved --mode $Mode --include-runtime 2>&1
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
        throw $msg
    }
    Write-Output ([string]$parsed.summary)
}
catch {
    if ($_.Exception.Message -like 'Artifact layout invalid:*') { throw }
    throw "Artifact layout invalid: $($_.Exception.Message)"
}
