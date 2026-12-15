$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$root = Split-Path -Parent $PSScriptRoot
$baseline = @{
    Core = 162239
    Prd = 36443
    Start = 72755
    FinalReview = 22041
}

function Get-Chars([string[]]$relativePaths) {
    return ($relativePaths | ForEach-Object {
        [System.IO.File]::ReadAllText((Join-Path $root $_), [System.Text.Encoding]::UTF8).Length
    } | Measure-Object -Sum).Sum
}

$shared = Get-Chars @('skills\_shared\workspace-rules.md')
$exploreSkill = Get-Chars @('skills\fp-explore\SKILL.md')
$exploreSkillMaxChars = 30000
$explorePublicMaxChars = 45000
$skillPaths = @(Get-ChildItem (Join-Path $root 'skills') -Filter 'SKILL.md' -Recurse | ForEach-Object { $_.FullName.Substring($root.Length + 1) })
$commandPaths = @(Get-ChildItem (Join-Path $root 'commands') -Filter 'fp-*.md' | ForEach-Object { $_.FullName.Substring($root.Length + 1) })

# Include the required reference for each caller. Optional branches stay separate.
$startEntry = $shared + (Get-Chars @('commands\fp-start.md', 'skills\fp-start\SKILL.md'))
$startExplore = $exploreSkill + (Get-Chars @('skills\fp-explore\references\start-routing.md'))
$quickEntry = $shared + (Get-Chars @('commands\fp-quick.md', 'skills\fp-quick\SKILL.md'))
$current = @{
    Core = $shared + (Get-Chars ($skillPaths + $commandPaths))
    Prd = $shared + (Get-Chars @('commands\fp-prd.md', 'skills\fp-prd\SKILL.md', 'skills\fp-prd-grill-me\SKILL.md'))
    Start = $startEntry + (Get-Chars @('skills\fp-design-review\SKILL.md', 'skills\fp-propose\SKILL.md', 'skills\fp-brainstorm\SKILL.md', 'skills\fp-plan\SKILL.md', 'skills\fp-plan-backend\SKILL.md', 'skills\fp-plan-frontend\SKILL.md', 'skills\fp-execute\SKILL.md', 'skills\fp-final-review\SKILL.md'))
    FinalReview = $shared + (Get-Chars @('commands\fp-final-review.md', 'skills\fp-final-review\SKILL.md', 'skills\fp-final-review\final-reviewer.md'))
    ExplorePublic = $shared + $exploreSkill + (Get-Chars @('commands\fp-explore.md', 'skills\fp-explore\references\standalone.md'))
    StartRouting = $startEntry + $startExplore
    QuickWithExplore = $quickEntry + $exploreSkill + (Get-Chars @('skills\fp-explore\references\quick.md'))
    QuickLegacyWithPropose = $quickEntry + (Get-Chars @('skills\fp-propose\SKILL.md'))
}
$current.PrdWithExplore = $current.Prd + $exploreSkill + (Get-Chars @('skills\fp-explore\references\prd-facts.md'))
$current.StartWithExplore = $current.Start + $startExplore

$rows = foreach ($name in @('Core', 'Prd', 'Start', 'FinalReview')) {
    $saved = $baseline[$name] - $current[$name]
    [PSCustomObject]@{
        Scenario = $name
        BaselineChars = $baseline[$name]
        CurrentChars = $current[$name]
        SavedChars = $saved
        Reduction = '{0:N1}%' -f (100 * $saved / $baseline[$name])
    }
}

Write-Output 'Static prompt-character proxy (lazy output templates excluded until their write phase):'
$rows | Format-Table -AutoSize

if ($exploreSkill -gt $exploreSkillMaxChars) {
    throw "fp-explore skill exceeds guard: $exploreSkill > $exploreSkillMaxChars"
}
if ($current.ExplorePublic -gt $explorePublicMaxChars) {
    throw "ExplorePublic exceeds guard: $($current.ExplorePublic) > $explorePublicMaxChars"
}

Write-Output 'Explore and caller prompt-character proxy (QuickLegacyWithPropose is a visible cost comparison, not a reduction gate):'
@('ExplorePublic', 'PrdWithExplore', 'StartRouting', 'StartWithExplore', 'QuickWithExplore', 'QuickLegacyWithPropose') | ForEach-Object {
    [PSCustomObject]@{ Scenario = $_; CurrentChars = $current[$_] }
} | Format-Table -AutoSize

Write-Output 'Additional characters only when selected (not including project data or shared conditional contracts):'
@('fp-explore\references\research.md', 'fp-prd\prototype.md', 'fp-start\resume.md', 'fp-start\eli5.md', 'fp-start\sdd.md') | ForEach-Object {
    [PSCustomObject]@{ Reference = $_; ExtraChars = Get-Chars @('skills\' + $_) }
} | Format-Table -AutoSize
