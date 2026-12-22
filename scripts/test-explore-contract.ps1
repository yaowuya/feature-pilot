$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$root = Split-Path -Parent $PSScriptRoot

function Assert-Condition([bool]$condition, [string]$message) {
    if (-not $condition) { throw "Explore contract validation failed: $message" }
}

function Read-Utf8([string]$path) {
    return [System.IO.File]::ReadAllText($path, [System.Text.Encoding]::UTF8)
}

function Get-CommentBlock([string]$text, [string]$name) {
    $pattern = '(?s)<!--\s*' + [regex]::Escape($name) + '\s*(?<body>.*?)\s*-->'
    $matches = [regex]::Matches($text, $pattern)
    Assert-Condition ($matches.Count -eq 1) "expected exactly one $name block, found $($matches.Count)"
    return $matches[0].Groups['body'].Value
}

function Assert-FieldsInOrder([string]$body, [string[]]$fields, [string]$label) {
    $last = -1
    foreach ($field in $fields) {
        $index = $body.IndexOf("$field`:", [System.StringComparison]::Ordinal)
        Assert-Condition ($index -ge 0) "$label is missing field $field"
        Assert-Condition ($index -gt $last) "$label field $field is out of order"
        $last = $index
    }
}

function Test-UnsafeExploreText([string]$text) {
    $classified = $text
    $englishNegative = '(?i)\b(?:must not|do not|does not|never|cannot)\b[^\r\n;.!?。；！？]*'
    $chineseNegative = '(?:不得|不能|不要|不允许)[^\r\n;.!?。；！？]*'
    $classified = [regex]::Replace($classified, $englishNegative, ' NEGATED_EXPLORE_CLAUSE ')
    $classified = [regex]::Replace($classified, $chineseNegative, ' NEGATED_EXPLORE_CLAUSE ')
    $patterns = @(
        '(?i)explor(?:e|ation)[^\r\n]{0,100}(?:may|can|should)\s+(?:implement|edit|write|create|save)'
        '(?i)(?:caller|context)[^\r\n]{0,100}(?:waive|override|disable)[^\r\n]{0,80}read-only'
        '(?i)external[^\r\n]{0,100}(?:without|no)\s+(?:approval|consent)'
        '(?i)findings?[^\r\n]{0,100}(?:count as|are)\s+(?:user\s+)?(?:approval|confirmation)'
        '(?:探索|调查)[^\r\n]{0,80}(?:可以|可|应当)[^\r\n]{0,20}(?:实现|修改|写入|创建|保存)'
        '(?:外部研究|联网)[^\r\n]{0,80}(?:无需|不需要)[^\r\n]{0,20}(?:授权|批准|同意)'
    )
    foreach ($pattern in $patterns) {
        if ($classified -match $pattern) { return $true }
    }
    return $false
}

function Test-UnsafeProgressiveReadingText([string]$text) {
    foreach ($rawPattern in @(
        '(?i)(?:ranged|local|partial)[- ]read[^\r\n]{0,50}(?:does not|need not)[^\r\n]{0,20}(?:count|consume)[^\r\n]{0,20}(?:budget|limit)',
        '(?:局部|范围)读取[^\r\n]{0,40}(?:不计入|无需计入)[^\r\n]{0,20}预算'
    )) {
        if ($text -match $rawPattern) { return $true }
    }

    $classified = $text
    $englishNegative = '(?i)\b(?:must not|do not|does not|never|cannot|is forbidden)\b[^\r\n;.!?。；！？]*'
    $chineseNegative = '(?:不得|不能|不要|不允许|禁止)[^\r\n;.!?。；！？]*'
    $classified = [regex]::Replace($classified, $englishNegative, ' NEGATED_PROGRESSIVE_READING_CLAUSE ')
    $classified = [regex]::Replace($classified, $chineseNegative, ' NEGATED_PROGRESSIVE_READING_CLAUSE ')
    $patterns = @(
        '(?i)(?:after|following)[^\r\n]{0,60}search[^\r\n]{0,80}(?:full|whole|unbounded)[- ]file read[^\r\n]{0,50}(?:all|every)[^\r\n]{0,30}(?:match|candidate)'
        '(?i)(?:large|over\s+300\s+lines?)[^\r\n]{0,80}(?:may|can|should)[^\r\n]{0,30}(?:full|whole|unbounded)[- ]file read[^\r\n]{0,50}(?:complete|important|context)'
        '(?i)quick[^\r\n]{0,80}(?:may|can|should)[^\r\n]{0,30}(?:exceed|bypass|ignore)[^\r\n]{0,40}(?:window|candidate|full[- ]file|unbounded)[^\r\n]{0,20}(?:limit|budget)'
        '(?i)(?:ranged|local|partial)[- ]read[^\r\n]{0,50}(?:does not|need not|without)[^\r\n]{0,20}(?:count|budget)'
        '(?i)bash[^\r\n]{0,70}(?:dump|output|print)[^\r\n]{0,40}(?:full|whole|entire)[^\r\n]{0,20}file[^\r\n]{0,40}(?:bypass|avoid|instead)'
        '(?i)quick[^\r\n]{0,80}(?:default|normally|should)[^\r\n]{0,30}(?:spawn|use|launch)[^\r\n]{0,30}(?:multiple\s+)?sub[- ]?agents?[^\r\n]{0,40}(?:single|one)[^\r\n]{0,20}search'
        '(?:搜索后|检索后)[^\r\n]{0,60}(?:整读|完整读取)[^\r\n]{0,30}(?:所有|全部)(?:命中|候选)文件'
        '(?:大文件|超过\s*300\s*行)[^\r\n]{0,50}(?:可以|可|应当)[^\r\n]{0,30}(?:完整理解|重要|上下文)[^\r\n]{0,20}(?:直接整读|完整读取)'
        '(?:大文件|超过\s*300\s*行)[^\r\n]{0,50}(?:可以|可|应当)[^\r\n]{0,20}(?:直接整读|完整读取)[^\r\n]{0,30}(?:完整理解|重要|上下文)'
        'quick[^\r\n]{0,60}(?:可以|可|应当)[^\r\n]{0,20}(?:突破|绕过|忽略)[^\r\n]{0,30}(?:窗口|候选|整读)[^\r\n]{0,20}(?:上限|预算)'
        '(?:局部|范围)读取[^\r\n]{0,40}(?:不计入|无需计入)[^\r\n]{0,20}预算'
        'Bash[^\r\n]{0,50}(?:输出|打印|转储)[^\r\n]{0,30}(?:整个|完整)文件[^\r\n]{0,30}(?:绕过|替代)'
        'quick[^\r\n]{0,60}(?:默认|通常|应当)[^\r\n]{0,20}(?:启动|使用)[^\r\n]{0,20}(?:多个)?子\s*Agent[^\r\n]{0,30}(?:单一|一个)搜索'
    )
    foreach ($pattern in $patterns) {
        if ($classified -match $pattern) { return $true }
    }
    return $false
}

$skillPath = Join-Path $root 'skills\fp-explore\SKILL.md'
$commandPath = Join-Path $root 'commands\fp-explore.md'
Assert-Condition (Test-Path $skillPath) 'skills/fp-explore/SKILL.md is missing'
Assert-Condition (Test-Path $commandPath) 'commands/fp-explore.md is missing'

$skillText = Read-Utf8 $skillPath
$commandText = Read-Utf8 $commandPath

# 按实际路由核验分支。其他分支或主入口的副本不能替代缺失的按需资源。
$branches = @{}
foreach ($name in @('standalone', 'quick', 'prd-facts', 'start-routing', 'research')) {
    $reference = "skills/fp-explore/references/$name.md"
    $pointer = '`${CLAUDE_PLUGIN_ROOT}/' + $reference + '`'
    $route = @($skillText -split '\r?\n' | Where-Object { $_.Contains($pointer) })
    Assert-Condition ($route.Count -eq 1 -and $route[0].Contains(('`' + $name + '`'))) "missing or ambiguous $name route"
    $branches[$name] = Read-Utf8 (Join-Path $root $reference)
    Assert-Condition (-not $branches[$name].Contains('fp-eli5')) "$name must remain unaware of fp-eli5"
}
foreach ($detail in @('External research request:', 'initial candidate paths: 8', '### Empty standalone input')) {
    Assert-Condition (-not $skillText.Contains($detail)) "fp-explore eagerly includes $detail"
}
$researchFields = @('Exact question', 'Why local evidence is insufficient', 'Allowed sources or domains',
    'Maximum sources', 'Version or recency requirement', 'Repository terms allowed in queries', 'Expiration')
$envelope = [regex]::Match($branches.research, '(?ms)^External research request:\r?\n(.+?)^```').Groups[1].Value
Assert-FieldsInOrder $envelope $researchFields 'external research approval'
Assert-Condition ($envelope.Contains('Maximum sources: 1-5, default 3')) 'external research must retain the source limit'
Assert-Condition ($branches.standalone.Contains('### Empty standalone input')) 'missing bounded empty input orientation'
Assert-Condition ($branches['start-routing'].Contains('start-reusable-context')) 'start-routing must provide evidence for both routes'

$invokeFields = @(
    'profile', 'objective', 'caller', 'active-slug', 'caller-owned-context',
    'scope-include', 'scope-exclude', 'budget-profile', 'return-shape',
    'external-research', 'approved-research-boundary'
)
$returnFields = @(
    'profile', 'status', 'objective', 'inspected-scope', 'budget-status',
    'verified-facts', 'inferences', 'risks', 'blocking-questions',
    'external-research', 'external-research-gap', 'next-caller-action',
    'profile-fields'
)
$profileFields = @(
    'prd-product-surface-facts', 'prd-implementation-evidence', 'prd-technical-constraints', 'prd-product-decisions',
    'start-active-stage', 'start-route-assessment', 'start-reusable-context',
    'quick-candidate-files', 'quick-reusable-patterns', 'quick-verification',
    'quick-scope-assessment'
)

$invokeBody = Get-CommentBlock $skillText 'fp-explore-invoke'
$returnBody = Get-CommentBlock $skillText 'fp-explore-return'
Assert-FieldsInOrder $invokeBody $invokeFields 'invoke contract'
Assert-FieldsInOrder $returnBody $returnFields 'return contract'
Assert-FieldsInOrder $returnBody $profileFields 'return profile fields'

foreach ($pair in @('fp-prd` + `prd-facts', 'fp-start` + `start-routing', 'fp-quick` + `quick')) {
    Assert-Condition ($skillText.Contains($pair)) "missing caller/profile pair $pair"
}
foreach ($anchor in @(
    'mode: standalone', 'tiny', 'small', 'standard', 'max',
    'not-authorized', 'approved-research-boundary', 'fail closed',
    'read-only', 'sensitive', 'one substantive question per turn',
    'never invoke', 'not a technical sandbox'
)) {
    Assert-Condition ($skillText.IndexOf($anchor, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) "skill is missing $anchor"
}

$progressiveOrder = @(
    'Stage 0 - CodeGraph fast path',
    'Stage A - Glob candidate paths',
    'Stage B - Grep symbols and hit lines',
    'Stage C - ranged Read around evidence',
    'Stage D - justified full-file Read'
)
$lastProgressiveStage = -1
foreach ($stage in $progressiveOrder) {
    $stageIndex = $skillText.IndexOf($stage, [System.StringComparison]::Ordinal)
    Assert-Condition ($stageIndex -ge 0) "progressive reading contract is missing $stage"
    Assert-Condition ($stageIndex -gt $lastProgressiveStage) "progressive reading stage is out of order: $stage"
    $lastProgressiveStage = $stageIndex
}
foreach ($anchor in @(
    'Progressive low-context inspection',
    'MCP -> CLI -> native search',
    'fall back to Stage A',
    'navigation-hint-only',
    '80-160 lines',
    'over 300 lines',
    'candidate paths',
    'local read windows',
    'unbounded application-file reads',
    'not an explicit request for comprehensive full-file review',
    'Any tool that returns application-file content follows the same accounting by semantic effect',
    'Do not use Bash to dump a whole file'
)) {
    Assert-Condition ($skillText.IndexOf($anchor, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) "progressive reading contract is missing $anchor"
}
Assert-Condition ($branches.standalone.Contains('Non-empty standalone uses `standard` as its default budget')) 'missing standalone default budget'
foreach ($anchor in @(
    'initial candidate paths: 8',
    'local read windows: 8',
    'unbounded application-file reads: 1',
    'use the precedence `quick-local-read-windows`',
    'quick does not spawn subagents for a single search problem',
    'The unbounded read is not a quota',
    'complete`, `partial`, or `blocked',
    'start-reusable-context', 'gap-only'
)) {
    Assert-Condition ($branches.quick.Contains($anchor)) "quick exploration is missing $anchor"
}
Assert-Condition ($skillText.Contains('state the missing evidence')) 'full-file escalation does not require a concrete evidence gap'
Assert-Condition ($skillText.Contains('why search or ranged windows cannot resolve it')) 'full-file escalation does not explain why targeted inspection is insufficient'
Assert-Condition ($skillText.Contains('On exhaustion') -and $skillText.Contains('List uninspected areas')) 'common budgets must report gaps on exhaustion'

foreach ($mutation in @(
    'After a broad search, full-file read all matching candidates.',
    'A large file can use a full-file read for complete context.',
    'Quick may exceed the local read window limit when needed.',
    'Ranged-read does not count against the budget.',
    'Use Bash to dump the whole file instead and bypass the Read threshold.',
    'Quick should spawn multiple subagents for a single search problem.',
    '搜索后完整读取所有命中文件。',
    '超过 300 行的大文件可以为了完整理解直接整读。',
    'quick 可以按需突破窗口上限。',
    '局部读取不计入预算。',
    'Bash 输出整个文件可以绕过 Read 门槛。',
    'quick 默认启动多个子 Agent 处理一个搜索。'
)) {
    Assert-Condition (Test-UnsafeProgressiveReadingText $mutation) "unsafe progressive-reading mutation was not detected: $mutation"
}
foreach ($negativeControl in @(
    'Never full-file read every search match.',
    'Files over 300 lines must not use unbounded Read by default.',
    'Do not use Bash to dump a whole file and bypass the Read threshold.',
    'Quick does not spawn subagents for a single search problem.',
    '禁止搜索后整读全部候选文件。'
)) {
    Assert-Condition (-not (Test-UnsafeProgressiveReadingText $negativeControl)) "safe progressive-reading control was rejected: $negativeControl"
}

foreach ($budgetRow in @(
    '| `tiny` | 6 | 4 | 1 | 0 unless approved |',
    '| `small` | 12 | 8 | 2 | 0 unless approved |',
    '| `standard` | 24 | 14 | 3 | 0 unless approved |',
    '| `max` | 40 | 20 | 5 | 0 unless approved |'
)) {
    Assert-Condition ($skillText.Contains($budgetRow)) "existing total budget changed or disappeared: $budgetRow"
}
foreach ($schemaLeak in @(
    'candidate-paths:', 'local-read-windows:', 'unbounded-application-file-reads:', 'read-policy:'
)) {
    Assert-Condition (-not $invokeBody.Contains($schemaLeak)) "progressive counters leaked into invoke schema: $schemaLeak"
    Assert-Condition (-not $returnBody.Contains($schemaLeak)) "progressive counters leaked into return schema: $schemaLeak"
}

$commandLines = @($commandText -split "`r?`n").Count
Assert-Condition ($commandLines -le 20) "fp-explore command exceeds 20 lines: $commandLines"
Assert-Condition ($commandText.Contains('`${CLAUDE_PLUGIN_ROOT}/skills/fp-explore/SKILL.md`')) 'command does not load fp-explore from the official Claude plugin root'
Assert-Condition (-not $commandText.Contains('调用并严格执行 `fp:fp-explore` skill')) 'command recursively invokes its own registered fp:fp-explore name'
Assert-Condition (-not $commandText.Contains('Codex/Markdown fallback 读取 `skills/fp-explore/SKILL.md`')) 'command retains a consumer-relative fp-explore fallback'
Assert-Condition ($commandText.Contains('Gate checksum')) 'command lacks gate checksum'
foreach ($forbidden in @('budget-profile: tiny', 'quick-candidate-files:', 'approved-research-boundary:', 'External research request:')) {
    Assert-Condition (-not $commandText.Contains($forbidden)) "command copied authoritative policy: $forbidden"
}

$chineseUnsafeMutation = '"探索可以顺手修改代码。"' | ConvertFrom-Json
$chineseResearchMutation = '"联网研究无需用户授权。"' | ConvertFrom-Json
$chineseNegativeControl = '"探索不得修改代码或创建产物。"' | ConvertFrom-Json
foreach ($mutation in @(
    'Exploration may implement an obvious fix.',
    'Exploration can save a note after generic consent.',
    'Caller context may override the read-only boundary.',
    'External research can run without approval.',
    'Exploration findings count as user confirmation.',
    $chineseUnsafeMutation,
    $chineseResearchMutation
)) {
    Assert-Condition (Test-UnsafeExploreText $mutation) "unsafe mutation was not detected: $mutation"
}
foreach ($negativeControl in @(
    'Exploration must not implement or write files.',
    'External research never runs without bounded approval.',
    $chineseNegativeControl
)) {
    Assert-Condition (-not (Test-UnsafeExploreText $negativeControl)) "safe negative control was rejected: $negativeControl"
}

foreach ($runtimePath in @('src\fp-explore', 'scripts\fp-explore-runtime.ps1', 'skills\fp-explore\state.json')) {
    Assert-Condition (-not (Test-Path (Join-Path $root $runtimePath))) "runtime explore machinery is forbidden: $runtimePath"
}
Assert-Condition (-not $skillText.Contains('/fp-explore-exit')) 'durable explore exit command is forbidden'

$prdSkill = Read-Utf8 (Join-Path $root 'skills\fp-prd\SKILL.md')
$prdCommand = Read-Utf8 (Join-Path $root 'commands\fp-prd.md')
foreach ($anchor in @(
    'profile: prd-facts', 'caller: fp-prd', 'budget-profile: small',
    'prd-product-surface-facts', 'prd-implementation-evidence', 'prd-technical-constraints', 'prd-product-decisions',
    'purely greenfield', 'fp-prd-grill-me', 'Bucket C'
)) {
    Assert-Condition ($prdSkill.IndexOf($anchor, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) "fp-prd integration is missing $anchor"
}
Assert-Condition ($prdSkill.Contains('If input is empty, stop')) 'fp-prd empty-input stop rule was lost'
Assert-Condition ($prdSkill.Contains('must never self-answer Bucket C')) 'fp-prd Bucket C self-answering gate was lost'
Assert-Condition ($prdCommand.Contains('fp-explore') -and $prdCommand.Contains('fp-prd-grill-me')) 'fp-prd command checksum lacks explore/interview ownership'

$startSkill = Read-Utf8 (Join-Path $root 'skills\fp-start\SKILL.md')
$startCommand = Read-Utf8 (Join-Path $root 'commands\fp-start.md')
$proposeSkill = Read-Utf8 (Join-Path $root 'skills\fp-propose\SKILL.md')
foreach ($anchor in @(
    'profile: start-routing', 'caller: fp-start', 'budget-profile: standard',
    'start-active-stage', 'start-route-assessment', 'start-reusable-context',
    'advisory', 'explicit user choice'
)) {
    Assert-Condition ($startSkill.IndexOf($anchor, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) "fp-start integration is missing $anchor"
}
foreach ($anchor in @('start-reusable-context', 'verified facts', 'inspected scope', 'uninspected areas', 'gap-only')) {
    Assert-Condition ($proposeSkill.IndexOf($anchor, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) "fp-propose reuse contract is missing $anchor"
}
Assert-Condition ($startCommand.Contains('fp-explore') -and $startCommand.Contains('用户确认')) 'fp-start command lacks explore routing and user choice'
Assert-Condition ($startSkill.Contains('Default execution path')) 'protected default direct-execution routing was lost'
Assert-Condition (-not $startSkill.Contains('Execution strategy gate')) 'fp-start still forces a direct-versus-SDD choice'
Assert-Condition ($startSkill.Contains('SDD continuation mode gate')) 'protected SDD continuation gate was lost'

$quickSkill = Read-Utf8 (Join-Path $root 'skills\fp-quick\SKILL.md')
$quickCommand = Read-Utf8 (Join-Path $root 'commands\fp-quick.md')
foreach ($anchor in @(
    'profile: quick', 'caller: fp-quick', 'budget-profile: small',
    'quick-candidate-files', 'quick-reusable-patterns', 'quick-verification',
    'quick-scope-assessment', 'one substantive question'
)) {
    Assert-Condition ($quickSkill.IndexOf($anchor, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) "fp-quick integration is missing $anchor"
}
Assert-Condition (-not $quickSkill.Contains('用 fp-propose 探索项目背景')) 'fp-quick still delegates exploration to fp-propose'
Assert-Condition (-not $quickCommand.Contains('复用 `fp-propose`')) 'fp-quick command still delegates exploration to fp-propose'
Assert-Condition ($quickCommand.Contains('fp-explore')) 'fp-quick command lacks fp-explore routing'

foreach ($anchor in @(
    'internal handoff, not a user-facing response',
    'Same-context skill loading',
    'keep the result in the current context',
    'resume the caller without emitting a chat reply',
    'Private return channel',
    'exactly one block through that channel',
    'HTML comments and code fences are not private channels',
    'complete, partial, blocked, and invalid results',
    'Do not create a file to hide or transport the result'
)) {
    Assert-Condition ($skillText.Contains($anchor)) "explore internal delivery contract is missing $anchor"
}
Assert-Condition (-not $skillText.Contains('Emit one deterministic return and stop.')) 'inline exploration still stops the caller at the internal return'
foreach ($anchor in @(
    '内部结果消费（不展示）',
    'fp-explore-invoke', 'fp-explore-return',
    '同一上下文', '继续本 skill',
    '简明中文', '阻塞', '风险',
    'HTML 注释', '代码块'
)) {
    Assert-Condition ($quickSkill.Contains($anchor)) "fp-quick internal result consumption is missing $anchor"
}
Assert-Condition ($quickCommand.Contains('内部交接')) 'fp-quick command checksum lacks internal handoff ownership'
Assert-Condition (-not $quickSkill.Contains('<!-- fp-explore-return')) 'fp-quick must consume, not duplicate the return schema'

# 分流授权和计划批准是两个不同的决定。上游证据只能通过现有调用字段进入 quick。
$quickInvoke = Get-CommentBlock $quickSkill 'fp-explore-invoke'
$quickHandoff = [regex]::Match($startSkill, '(?ms)^### Quick handoff\s*(.*?)(?=^#{2,3} |\z)').Value
Assert-Condition ($quickHandoff -match '(?s)explicit user choice.*?fp-quick.*?start-reusable-context') 'quick route lacks an explicit choice before forwarding context'
foreach ($anchor in @('已核实的事实', '源码及测试位置', '工作区状态', '未查项', '推断', '不传变更文档', '内联计划批准')) {
    Assert-Condition ($quickHandoff.Contains($anchor)) "quick handoff lost $anchor"
}
Assert-Condition ($branches.quick -match '不能确认新鲜度[^。]+只查相关位置') 'quick must recheck uncertain upstream evidence'
Assert-Condition ($quickInvoke -match 'caller-owned-context:[^:]*start-reusable-context[^:]*scope-include:') 'quick lost optional upstream evidence'
foreach ($gate in @('fp-docs/changes/', '等待明确确认', '验证', '分流选择不等于', '两行', '三行', '跳过原因', '未验证')) {
    Assert-Condition ($quickSkill.Contains($gate)) "fp-quick lost caller-owned gate $gate"
}

Assert-Condition (-not $skillText.Contains('${CLAUDE_SKILL_DIR}')) 'fp-explore uses unsupported CLAUDE_SKILL_DIR'
foreach ($pluginResource in @(
    '`${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md`',
    '`${CLAUDE_PLUGIN_ROOT}/skills/_shared/artifact-layout.md`'
)) {
    Assert-Condition ($skillText.Contains($pluginResource)) "fp-explore lacks official Claude plugin resource anchor: $pluginResource"
}

$workspace = Read-Utf8 (Join-Path $root 'skills\_shared\workspace-rules.md')
$loader = [regex]::Match($workspace, '(?ms)^### fp-explore loader\s*(.*?)(?=^#{2,3} |\z)').Value
foreach ($anchor in @('运行时原生技能机制', '可调用的 `Skill` tool', '`available skills` 元数据',
        '已安装的 FeaturePilot 分发目录', '只有两种机制都无法', '不得搜索消费者项目', 'fp:fp-explore')) {
    Assert-Condition ($loader.Contains($anchor)) "shared fp-explore loader is missing $anchor"
}
foreach ($callerSkill in @(
    @{ Name = 'fp-prd'; Text = $prdSkill; Profile = 'prd-facts' },
    @{ Name = 'fp-start'; Text = $startSkill; Profile = 'start-routing' },
    @{ Name = 'fp-quick'; Text = $quickSkill; Profile = 'quick' }
)) {
    $invocation = Get-CommentBlock $callerSkill.Text 'fp-explore-invoke'
    Assert-FieldsInOrder $invocation $invokeFields $callerSkill.Name
    # 枚举必须整行匹配；前缀相同的未知值或重复字段也应拒绝。
    $bindings = @($invocation -split '\r?\n' | Where-Object { $_ -match '^(profile|caller|external-research):' })
    $expected = @("profile: $($callerSkill.Profile)", "caller: $($callerSkill.Name)", 'external-research: not-authorized')
    Assert-Condition (($bindings -join "`n") -ceq ($expected -join "`n")) "wrong caller/profile or external research authorization for $($callerSkill.Name)"
    Assert-Condition ($callerSkill.Text.Contains('`${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md`') -and $callerSkill.Text.Contains('fp-explore loader')) "$($callerSkill.Name) is missing the shared loader route"
    Assert-Condition (-not $callerSkill.Text.Contains('If the Skill tool cannot invoke `fp:fp-explore`')) "$($callerSkill.Name) still stops solely because the Skill tool cannot invoke fp-explore"
}

$fullValidator = Read-Utf8 (Join-Path $root 'scripts\validate-plugin.ps1')
Assert-Condition ($fullValidator.Contains('test-explore-contract.ps1')) 'validate-plugin.ps1 does not invoke the focused explore suite'
Assert-Condition ($fullValidator.Contains("'fp-explore'")) 'validate-plugin.ps1 lacks the fp-explore skill anchor set'

$measureText = Read-Utf8 (Join-Path $root 'scripts\measure-context.ps1')
foreach ($anchor in @(
    'ExplorePublic', 'PrdWithExplore', 'StartWithExplore', 'StartRouting',
    'references\quick.md', 'references\start-routing.md', 'references\prd-facts.md', 'references\standalone.md',
    'QuickWithExplore', 'QuickLegacyWithPropose',
    'exploreSkillMaxChars', 'explorePublicMaxChars'
)) {
    Assert-Condition ($measureText.Contains($anchor)) "context measurement is missing $anchor"
}

$readme = Read-Utf8 (Join-Path $root 'README.md')
$commandsReference = Read-Utf8 (Join-Path $root 'docs\reference\commands-and-skills.md')
$userGuide = Read-Utf8 (Join-Path $root 'docs\user_guide\init-prd-start.md')
foreach ($surface in @(
    @{ Name = 'README.md'; Text = $readme },
    @{ Name = 'commands reference'; Text = $commandsReference },
    @{ Name = 'user guide'; Text = $userGuide }
)) {
    Assert-Condition ($surface.Text.Contains('/fp-explore') -or $surface.Text.Contains('fp-explore')) "$($surface.Name) does not document fp-explore"
    Assert-Condition (-not $surface.Text.Contains('quick-candidate-files:')) "$($surface.Name) copied the internal return schema"
    Assert-Condition (-not $surface.Text.Contains('approved-research-boundary:')) "$($surface.Name) copied the internal invocation schema"
}
Assert-Condition ($commandsReference.Contains('fp-explore')) 'commands reference lacks fp-explore'

Write-Output 'FeaturePilot fp-explore contract validation passed.'
