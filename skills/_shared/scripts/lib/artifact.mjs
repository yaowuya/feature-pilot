import fs from 'node:fs';
import path from 'node:path';
import {
  ValidationError,
  getBoolFlag,
  getStringFlag,
  isDir,
  isFile,
  makeResult,
  normalizePath,
  readText,
  splitLines,
  toPosixRelative,
  writeTextUtf8,
} from './common.mjs';

const ALLOWED_INDEX_SECTIONS = new Set([
  'navigation',
  'metadata',
  'fragment manifest',
  'canonical entrypoint',
  'entrypoints',
]);

const ALLOWED_PLAN_KINDS = new Set(['context', 'interface', 'tasks', 'coverage']);

const OVERVIEW_ALLOWED_HEADERS = new Map([
  ['canonical end entrypoints', 'End|Canonical entrypoint|Mode'],
  ['cross-end dependency edges', 'From task|To task|Shared contract / gate'],
  ['cross-end execution stages', 'Stage|Ends / cross-end gate|Exit condition'],
  ['progress totals', 'End|Total|Complete|Remaining'],
]);

const OVERVIEW_LEGACY_RE = /^(?:Plan Entrypoints|Cross-end Execution Order|Progress Summary)$/i;
const TASK_CHECKBOX_RE = /^\s*-\s*\[( |x|X)\]\s+\*\*Task\s+((?:backend|frontend)-\d{3})\b/gim;
const TASK_DECL_RE = /^\s*(?:#{1,6}\s+|-\s*\[(?: |x|X)\]\s+\*\*)Task\s+((?:backend|frontend)-\d{3})\b/gim;
const ANY_CHECKBOX_RE = /^\s*-\s*\[(?: |x|X)\]/m;
const DEPENDS_ON_RE = /^\s*(?:\*\*Depends on:\*\*|Depends on:)\s*([^\r\n]+)\s*$/gim;
const RUNTIME_SUBDIRS = new Set(['.fp-execute', '.fp-coverage', '.fp-module-review', 'prototype']);

function relToChange(changeRoot, filePath) {
  try {
    return toPosixRelative(changeRoot, filePath);
  } catch {
    throw new ValidationError(`artifact path escapes change directory: ${filePath}`);
  }
}

function getMetrics(filePath) {
  const text = readText(filePath);
  return { lines: splitLines(text).length, characters: text.length };
}

function checkIndexMetadataOnly(lines, manifestStart, manifestEnd, indexPath, changeRoot) {
  let headingOneCount = 0;
  let currentSection = null;
  for (let i = 0; i < lines.length; i++) {
    if (i >= manifestStart && i <= manifestEnd) continue;
    const line = lines[i].trim();
    if (!line) continue;
    if (/^#\s+\S.*$/.test(line)) {
      if (i >= manifestStart) {
        throw new ValidationError(
          `split index requires exactly one H1 title before the manifest: ${relToChange(changeRoot, indexPath)}:${i + 1}`,
        );
      }
      headingOneCount++;
      if (headingOneCount > 1) {
        throw new ValidationError(
          `split index contains detailed body content outside the metadata/navigation recipe: ${relToChange(changeRoot, indexPath)}:${i + 1}`,
        );
      }
      currentSection = null;
      continue;
    }
    const h2 = /^##\s+([^#].*?)\s*$/.exec(line);
    if (h2) {
      if (headingOneCount !== 1) {
        throw new ValidationError(
          `split index H1 title must be the first non-empty line: ${relToChange(changeRoot, indexPath)}:${i + 1}`,
        );
      }
      const section = h2[1].replace(/\s+/g, ' ').trim().toLowerCase();
      if (!ALLOWED_INDEX_SECTIONS.has(section)) {
        throw new ValidationError(
          `split index contains detailed body content outside the metadata/navigation recipe: ${relToChange(changeRoot, indexPath)}:${i + 1}`,
        );
      }
      currentSection = section;
      continue;
    }
    if (currentSection && /^\s*-\s+(?:\[[^\]]+\]\([^)]+\)|(?:[^:]+:\s*)?`[^`]+`)\s*$/.test(line)) {
      continue;
    }
    throw new ValidationError(
      `split index contains detailed body content outside the metadata/navigation recipe: ${relToChange(changeRoot, indexPath)}:${i + 1}`,
    );
  }
  if (headingOneCount !== 1) {
    throw new ValidationError(
      `split index metadata/navigation recipe requires exactly one H1 title: ${relToChange(changeRoot, indexPath)}`,
    );
  }
}

/** Parse and validate a split `00-index.md` `## Fragment Manifest` table in canonical order. */
export function readFragmentManifest(indexPath, changeRoot) {
  const lines = splitLines(readText(indexPath));
  const headingIndexes = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() === '## Fragment Manifest') headingIndexes.push(i);
  }
  if (headingIndexes.length !== 1) {
    throw new ValidationError(
      `split index requires exactly one ## Fragment Manifest heading: ${relToChange(changeRoot, indexPath)}`,
    );
  }
  const headingIdx = headingIndexes[0];
  let headerIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() === '| Order | File | Kind | Owns |') {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx < 0) {
    throw new ValidationError(
      `fragment index must contain the exact '| Order | File | Kind | Owns |' table: ${relToChange(changeRoot, indexPath)}`,
    );
  }
  if (headerIdx <= headingIdx) {
    throw new ValidationError(
      `fragment manifest table must follow ## Fragment Manifest: ${relToChange(changeRoot, indexPath)}`,
    );
  }
  for (let i = headingIdx + 1; i < headerIdx; i++) {
    if (lines[i].trim()) {
      throw new ValidationError(
        `fragment manifest table must directly follow ## Fragment Manifest: ${relToChange(changeRoot, indexPath)}:${i + 1}`,
      );
    }
  }
  if (
    headerIdx + 1 >= lines.length ||
    !/^\|\s*:?-{3,}:?\s*\|\s*:?-{3,}:?\s*\|\s*:?-{3,}:?\s*\|\s*:?-{3,}:?\s*\|$/.test(lines[headerIdx + 1].trim())
  ) {
    throw new ValidationError(
      `fragment index has an invalid manifest separator: ${relToChange(changeRoot, indexPath)}`,
    );
  }

  const rows = [];
  let manifestEndIdx = headerIdx + 1;
  for (let i = headerIdx + 2; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line.startsWith('|')) break;
    const cols = line.replace(/^\|/, '').replace(/\|$/, '').split('|');
    if (cols.length !== 4) {
      throw new ValidationError(
        `fragment manifest row must have four columns: ${relToChange(changeRoot, indexPath)}:${i + 1}`,
      );
    }
    const orderRaw = cols[0].trim();
    if (!/^-?\d+$/.test(orderRaw)) {
      throw new ValidationError(
        `fragment manifest order must be an integer: ${relToChange(changeRoot, indexPath)}:${i + 1}`,
      );
    }
    const order = Number.parseInt(orderRaw, 10);
    const file = cols[1].trim().replace(/^`|`$/g, '').trim();
    const kind = cols[2].trim().replace(/^`|`$/g, '').trim();
    const owns = cols[3].trim().replace(/^`|`$/g, '').trim();
    if (!file || !kind || !owns) {
      throw new ValidationError(
        `fragment manifest fields may not be empty: ${relToChange(changeRoot, indexPath)}:${i + 1}`,
      );
    }
    rows.push({ order, file, kind, owns, path: null, relativePath: null });
    manifestEndIdx = i;
  }
  if (rows.length === 0) {
    throw new ValidationError(
      `fragment manifest has no fragments: ${relToChange(changeRoot, indexPath)}`,
    );
  }
  checkIndexMetadataOnly(lines, headerIdx, manifestEndIdx, indexPath, changeRoot);

  const directory = normalizePath(path.dirname(indexPath));
  const seenFiles = new Set();
  const seenOwnership = new Set();
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.order !== i + 1) {
      throw new ValidationError(
        `fragment manifest order must be consecutive from 1: ${relToChange(changeRoot, indexPath)}`,
      );
    }
    const resolvedFrag = normalizePath(path.join(directory, row.file));
    const parentOfFrag = normalizePath(path.dirname(resolvedFrag));
    if (
      (process.platform === 'win32'
        ? parentOfFrag.toLowerCase() !== directory.toLowerCase()
        : parentOfFrag !== directory)
    ) {
      throw new ValidationError(`fragment path escapes split directory: ${row.file}`);
    }
    const baseName = path.basename(resolvedFrag);
    if (path.extname(resolvedFrag).toLowerCase() !== '.md' || baseName.toLowerCase() === '00-index.md') {
      throw new ValidationError(`fragment must be a direct Markdown sibling other than 00-index.md: ${row.file}`);
    }
    const fileKey = baseName.toLowerCase();
    if (seenFiles.has(fileKey)) {
      throw new ValidationError(`fragment is listed more than once: ${row.file}`);
    }
    seenFiles.add(fileKey);
    const ownerKey = row.owns.replace(/\s+/g, ' ').trim().toLowerCase();
    if (seenOwnership.has(ownerKey)) {
      throw new ValidationError(
        `duplicate ownership '${row.owns}' in ${relToChange(changeRoot, indexPath)}`,
      );
    }
    seenOwnership.add(ownerKey);
    if (!isFile(resolvedFrag)) {
      throw new ValidationError(
        `missing fragment '${row.file}' listed by ${relToChange(changeRoot, indexPath)}`,
      );
    }
    row.path = resolvedFrag;
    row.relativePath = relToChange(changeRoot, resolvedFrag);
  }

  const siblings = fs
    .readdirSync(directory, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.md') && e.name.toLowerCase() !== '00-index.md');
  for (const sib of siblings) {
    if (!seenFiles.has(sib.name.toLowerCase())) {
      throw new ValidationError(
        `unindexed fragment '${sib.name}' beside ${relToChange(changeRoot, indexPath)}`,
      );
    }
  }
  if (siblings.length !== rows.length) {
    throw new ValidationError(
      `fragment manifest does not match direct Markdown siblings: ${relToChange(changeRoot, indexPath)}`,
    );
  }
  return rows;
}

function checkStructuralConflicts(changeRoot) {
  const conflicts = [];
  for (const end of ['backend', 'frontend']) {
    const hist = `design-${end}.md`;
    if (isFile(path.join(changeRoot, hist))) {
      conflicts.push(`${hist} is not a supported artifact layout`);
    }
  }
  const pairs = [
    { file: 'prd.md', dir: 'prd/' },
    { file: 'proposal.md', dir: 'proposal/' },
    { file: 'design/backend.md', dir: 'design/backend/' },
    { file: 'design/frontend.md', dir: 'design/frontend/' },
    { file: 'tasks/plan-backend.md', dir: 'tasks/backend/' },
    { file: 'tasks/plan-frontend.md', dir: 'tasks/frontend/' },
  ];
  for (const pair of pairs) {
    if (isFile(path.join(changeRoot, pair.file)) && isDir(path.join(changeRoot, pair.dir.replace(/\/$/, '')))) {
      conflicts.push(`${pair.file} plus ${pair.dir} are mutually exclusive forms`);
    }
  }
  if (conflicts.length > 0) {
    throw new ValidationError(`structural conflicts: ${conflicts.join('; ')}`);
  }
}

function checkOrderedUniqueHeadings(text, headings, failureMessage) {
  const normalized = `\n${text.replace(/\r\n/g, '\n').replace(/\n+$/, '')}\n`;
  let lastIdx = -1;
  for (const heading of headings) {
    const needle = `\n${heading}\n`;
    const first = normalized.indexOf(needle);
    const last = normalized.lastIndexOf(needle);
    if (first < 0 || first !== last || first <= lastIdx) {
      throw new ValidationError(`${failureMessage}: ${heading}`);
    }
    lastIdx = first;
  }
}

function checkPrdLogicalTemplate(text) {
  const headings = [
    '## 一、用户故事',
    '### 1.1 用户故事',
    '### 1.2 业务问题与预期目标',
    '## 二、核心业务流程',
    '## 三、功能需求',
    '## 四、非功能需求',
    '### 4.1 性能要求',
    '### 4.2 安全需求',
    '### 4.3 操作日志记录',
    '## 五、测试建议',
    '## 六、待确认问题',
  ];
  checkOrderedUniqueHeadings(text, headings, 'PRD logical template is missing required headings or canonical order');
  const norm = text.replace(/\r\n/g, '\n');
  const s3Start = norm.indexOf('## 三、功能需求');
  const s4Start = norm.indexOf('## 四、非功能需求');
  const featureMatches = [...norm.matchAll(/^### 3\.(\d+)\s+\S.*$/gm)];
  if (featureMatches.length < 1) {
    throw new ValidationError('PRD logical template is missing a functional feature section');
  }
  for (let idx = 0; idx < featureMatches.length; idx++) {
    const match = featureMatches[idx];
    if (match.index <= s3Start || match.index >= s4Start) {
      throw new ValidationError('PRD functional feature headings must stay between section three and section four');
    }
    const num = match[1];
    const nextIdx =
      idx + 1 < featureMatches.length && featureMatches[idx + 1].index < s4Start
        ? featureMatches[idx + 1].index
        : s4Start;
    const block = norm.slice(match.index, nextIdx);
    const isLegacy = block.includes(`#### 3.${num}.4 页面元素`);
    const labels = isLegacy
      ? ['功能说明', '交互逻辑', '异常处理', '页面元素', '原型']
      : ['功能说明', '交互逻辑', '异常处理', '原型'];
    const reqSubs = labels.map((lbl, i) => `#### 3.${num}.${i + 1} ${lbl}`);
    checkOrderedUniqueHeadings(block, reqSubs, `PRD logical template is missing required feature fields for 3.${num}`);
    if (isLegacy) {
      if (!/^\|\s*元素名\s*\|\s*类型\s*\|\s*说明\s*\|\s*校验规则\s*\|\s*$/m.test(block)) {
        throw new ValidationError(`PRD legacy page-elements feature block is missing its required table for 3.${num}`);
      }
    }
  }
  const requiredTables = [
    /^\|\s*异常场景\s*\|\s*触发条件\s*\|\s*系统处理方式\s*\|\s*用户提示\s*\|\s*$/m,
    /^\|\s*操作\s*\|\s*是否记录日志\s*\|\s*记录信息\s*\|\s*$/m,
    /^\|\s*场景\s*\|\s*前置条件\s*\|\s*操作\s*\|\s*预期结果\s*\|\s*$/m,
  ];
  for (const re of requiredTables) {
    if (!re.test(norm)) {
      throw new ValidationError('PRD logical template is missing a required table');
    }
  }
}

function checkProposalLogicalTemplate(text) {
  checkOrderedUniqueHeadings(
    text,
    [
      '## Why',
      '## What Changes',
      '## Capabilities',
      '### New Capabilities',
      '### Modified Capabilities',
      '## Out of Scope',
      '## Impact',
    ],
    'proposal logical headings must appear exactly once in canonical order',
  );
  const norm = text.replace(/\r\n/g, '\n');
  const whatStart = norm.indexOf('## What Changes');
  const capStart = norm.indexOf('## Capabilities');
  const changes = [...norm.matchAll(/^### (\d+)\.\s+\S.*$/gm)];
  if (changes.length < 1) {
    throw new ValidationError('proposal logical template requires at least one numbered change');
  }
  for (const ch of changes) {
    if (ch.index <= whatStart || ch.index >= capStart) {
      throw new ValidationError('proposal numbered changes must stay between What Changes and Capabilities');
    }
  }
}

function checkPlanManifestKinds(rows, end) {
  const counts = { context: 0, interface: 0, tasks: 0, coverage: 0 };
  for (const row of rows) {
    const kind = row.kind.toLowerCase();
    if (!ALLOWED_PLAN_KINDS.has(kind)) {
      throw new ValidationError(`${end} plan contains unsupported fragment kind '${kind}'`);
    }
    counts[kind]++;
  }
  for (const req of ['context', 'interface', 'coverage']) {
    if (counts[req] !== 1) {
      throw new ValidationError(`${end} plan requires exactly one ${req} fragment`);
    }
  }
  if (counts.tasks < 1) {
    throw new ValidationError(`${end} plan requires one or more tasks fragments`);
  }
}

function checkDesignIndex(indexPath, representations, changeRoot, sizeCandidates) {
  const actualEnds = Object.keys(representations);
  const hasIndex = isFile(indexPath);
  if (actualEnds.length > 0 && !hasIndex) {
    throw new ValidationError('design artifacts require design/00-index.md');
  }
  if (!hasIndex) return;
  if (actualEnds.length === 0) {
    throw new ValidationError('design/00-index.md exists without design artifacts');
  }
  sizeCandidates.add(normalizePath(indexPath));
  const lines = splitLines(readText(indexPath));
  const nonEmpty = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim()) nonEmpty.push({ text: lines[i].trim(), line: i + 1 });
  }
  if (nonEmpty.length === 0 || !/^#\s+\S/.test(nonEmpty[0].text)) {
    throw new ValidationError(
      'design index contains detailed content outside its metadata-only recipe: H1 title must be first',
    );
  }
  const h1Rows = nonEmpty.filter((r) => /^#\s+\S/.test(r.text));
  const endMapHeadings = nonEmpty.filter((r) => r.text === '## Canonical End Entrypoints');
  if (h1Rows.length !== 1 || endMapHeadings.length !== 1) {
    throw new ValidationError(
      'design index contains detailed content outside its metadata-only recipe: exact H1 and end-map section required',
    );
  }
  const headerIdx = lines.findIndex((l) => l === '| End | Canonical entrypoint | Mode |');
  if (
    headerIdx < 0 ||
    headerIdx + 1 >= lines.length ||
    !/^\|\s*:?-{3,}:?\s*\|\s*:?-{3,}:?\s*\|\s*:?-{3,}:?\s*\|$/.test(lines[headerIdx + 1].trim())
  ) {
    throw new ValidationError('design index requires the exact End, Canonical entrypoint, Mode table');
  }
  if (headerIdx + 1 <= endMapHeadings[0].line) {
    throw new ValidationError(
      'design index contains detailed content outside its metadata-only recipe: end-map table must follow its section',
    );
  }
  const seen = new Set();
  let tableEnd = headerIdx + 1;
  for (let i = headerIdx + 2; i < lines.length && lines[i].trim().startsWith('|'); i++) {
    const cells = lines[i]
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((c) => c.trim());
    if (cells.length !== 3) {
      throw new ValidationError('design index row must have three columns');
    }
    const end = cells[0];
    if (end !== 'Backend' && end !== 'Frontend') {
      throw new ValidationError(`design index contains extra end ${end}`);
    }
    if (seen.has(end)) {
      throw new ValidationError(`design index duplicates end ${end}`);
    }
    seen.add(end);
    const key = end.toLowerCase();
    if (!representations[key]) {
      throw new ValidationError(`design index contains extra end ${end}`);
    }
    const entry = cells[1].replace(/^`|`$/g, '');
    const expected = representations[key];
    if (entry !== expected.entry || cells[2] !== expected.mode) {
      throw new ValidationError(
        `design index entry for ${end} is '${entry}' (${cells[2]}), expected ${expected.entry} (${expected.mode})`,
      );
    }
    tableEnd = i;
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (
      i === h1Rows[0].line - 1 ||
      i === endMapHeadings[0].line - 1 ||
      (i >= headerIdx && i <= tableEnd)
    ) {
      continue;
    }
    if (
      i < endMapHeadings[0].line - 1 &&
      /^\s*-\s+(?:\[[^\]]+\]\([^)]+\)|[^`]*`design\/[^`]+`[^`]*)\s*$/.test(line)
    ) {
      continue;
    }
    throw new ValidationError(
      `design index contains detailed content outside its metadata-only recipe: ${relToChange(changeRoot, indexPath)}:${i + 1}`,
    );
  }
  for (const end of actualEnds) {
    const display = end[0].toUpperCase() + end.slice(1);
    if (!seen.has(display)) {
      throw new ValidationError(`design index is missing end ${display}`);
    }
  }
}

function parseTaskDependencyIds(value, taskId) {
  const trimmed = value.trim();
  if (/^none$/i.test(trimmed)) return [];
  if (!/^`?(?:backend|frontend)-\d{3}`?(?:\s*,\s*`?(?:backend|frontend)-\d{3}`?)*$/i.test(trimmed)) {
    throw new ValidationError(`task ${taskId} has invalid Depends on syntax: '${value}'`);
  }
  const ids = [...trimmed.matchAll(/(?:backend|frontend)-\d{3}/gi)].map((m) => m[0].toLowerCase());
  if (new Set(ids).size !== ids.length) {
    throw new ValidationError(`task ${taskId} declares a duplicate dependency`);
  }
  return ids;
}

function extractTaskGraph(files, taskFileKinds, changeRoot) {
  const ownership = {};
  const ownerRelative = {};
  const declarations = {};
  const checkboxCounts = {};
  const dependencies = {};
  const states = {};
  const titles = {};
  const uniqueFiles = [...new Set(files)];

  for (const file of uniqueFiles) {
    const normFile = normalizePath(file);
    const text = readText(normFile);
    const kind = taskFileKinds.get(normFile);
    const cbMatches = [...text.matchAll(new RegExp(TASK_CHECKBOX_RE.source, 'gim'))];
    if (cbMatches.length > 0 && kind !== 'tasks') {
      throw new ValidationError(`task checkbox in non-task file: ${relToChange(changeRoot, normFile)}`);
    }
    for (let idx = 0; idx < cbMatches.length; idx++) {
      const m = cbMatches[idx];
      const id = m[2].toLowerCase();
      checkboxCounts[id] = (checkboxCounts[id] || 0) + 1;
      if (checkboxCounts[id] > 1) {
        throw new ValidationError(`duplicate task checkbox for ${id}`);
      }
      ownership[id] = normFile;
      ownerRelative[id] = relToChange(changeRoot, normFile);
      states[id] = /^x$/i.test(m[1]);
      const lineEnd = text.indexOf('\n', m.index);
      const firstLine = text.slice(m.index, lineEnd === -1 ? text.length : lineEnd).trim();
      titles[id] = firstLine.replace(/^\s*-\s*\[[ xX]\]\s*/, '');

      const blockEnd = idx + 1 < cbMatches.length ? cbMatches[idx + 1].index : text.length;
      const block = text.slice(m.index, blockEnd);
      const depMatches = [...block.matchAll(new RegExp(DEPENDS_ON_RE.source, 'gim'))];
      if (depMatches.length !== 1) {
        throw new ValidationError(`task ${id} must declare exactly one Depends on field`);
      }
      dependencies[id] = parseTaskDependencyIds(depMatches[0][1], id);
    }

    const declMatches = [...text.matchAll(new RegExp(TASK_DECL_RE.source, 'gim'))];
    for (const m of declMatches) {
      const id = m[1].toLowerCase();
      declarations[id] = (declarations[id] || 0) + 1;
      if (declarations[id] > 1) {
        throw new ValidationError(`duplicate task ID ${id}`);
      }
    }
  }

  for (const id of Object.keys(declarations)) {
    if (!checkboxCounts[id]) {
      throw new ValidationError(`task ID ${id} has no owner checkbox`);
    }
  }
  for (const id of Object.keys(ownership)) {
    const rel = ownerRelative[id].toLowerCase();
    if (/^tasks\/(?:plan-)?backend(?:\.md|\/)/.test(rel) && !id.startsWith('backend-')) {
      throw new ValidationError(`task ID ${id} is owned by a backend plan file`);
    }
    if (/^tasks\/(?:plan-)?frontend(?:\.md|\/)/.test(rel) && !id.startsWith('frontend-')) {
      throw new ValidationError(`task ID ${id} is owned by a frontend plan file`);
    }
  }
  return { ownership, ownerRelative, dependencies, states, titles };
}

function validateTaskDependencyGraph(graph) {
  for (const id of Object.keys(graph.dependencies)) {
    for (const dep of graph.dependencies[id]) {
      if (!Object.prototype.hasOwnProperty.call(graph.ownership, dep)) {
        throw new ValidationError(`task ${id} references unknown dependency ${dep}`);
      }
    }
  }
  const remaining = new Map();
  for (const id of Object.keys(graph.ownership)) {
    remaining.set(id, [...graph.dependencies[id]]);
  }
  const topoOrder = [];
  while (remaining.size > 0) {
    const ready = [...remaining.entries()]
      .filter(([, deps]) => deps.length === 0)
      .map(([id]) => id)
      .sort((a, b) => a.localeCompare(b));
    if (ready.length === 0) {
      throw new ValidationError('task dependency cycle detected');
    }
    for (const id of ready) {
      topoOrder.push(id);
      remaining.delete(id);
      for (const [other, deps] of remaining.entries()) {
        remaining.set(
          other,
          deps.filter((d) => d !== id),
        );
      }
    }
  }
  return topoOrder;
}

function failOverviewRecipe(overviewPath, changeRoot, lineNum, reason) {
  throw new ValidationError(
    `overview contains same-end implementation details or prose outside the cross-end metadata/navigation/table recipe: ${relToChange(changeRoot, overviewPath)}:${lineNum} (${reason})`,
  );
}

function readOverviewTables(lines, overviewPath, changeRoot) {
  const seenSections = new Set();
  const tables = new Map();
  let headingOneSeen = false;
  let firstNonEmptySeen = false;
  let currentSection = null;
  let currentSectionHasTable = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (!firstNonEmptySeen) {
      firstNonEmptySeen = true;
      if (!/^#\s+\S.*$/.test(line)) {
        failOverviewRecipe(overviewPath, changeRoot, i + 1, 'H1 title must be first');
      }
    }
    if (/^#\s+\S.*$/.test(line)) {
      if (headingOneSeen) failOverviewRecipe(overviewPath, changeRoot, i + 1, 'multiple H1 titles');
      headingOneSeen = true;
      continue;
    }
    const h2 = /^##\s+([^#].*?)\s*$/.exec(line);
    if (h2) {
      if (currentSection && !currentSectionHasTable) {
        failOverviewRecipe(overviewPath, changeRoot, i + 1, `section '${currentSection}' has no table`);
      }
      const rawSec = h2[1].trim();
      const sec = rawSec.replace(/\s+/g, ' ').toLowerCase();
      if (OVERVIEW_LEGACY_RE.test(rawSec)) {
        throw new ValidationError('old all-task overview schema is not supported');
      }
      if (!OVERVIEW_ALLOWED_HEADERS.has(sec)) {
        failOverviewRecipe(overviewPath, changeRoot, i + 1, `section '${sec}' is not cross-end metadata`);
      }
      if (seenSections.has(sec)) {
        failOverviewRecipe(overviewPath, changeRoot, i + 1, `duplicate section '${sec}'`);
      }
      seenSections.add(sec);
      currentSection = sec;
      currentSectionHasTable = false;
      continue;
    }
    if (line.startsWith('|')) {
      if (!currentSection || currentSectionHasTable) {
        failOverviewRecipe(overviewPath, changeRoot, i + 1, 'table is outside its permitted section');
      }
      const headerCells = line
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim());
      if (headerCells.join('|') !== OVERVIEW_ALLOWED_HEADERS.get(currentSection)) {
        failOverviewRecipe(overviewPath, changeRoot, i + 1, `table header is invalid for '${currentSection}'`);
      }
      if (i + 1 >= lines.length) {
        failOverviewRecipe(overviewPath, changeRoot, i + 1, 'table separator is missing');
      }
      const sepCells = lines[i + 1]
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim());
      if (sepCells.length !== headerCells.length || sepCells.some((c) => !/^:?-{3,}:?$/.test(c))) {
        failOverviewRecipe(overviewPath, changeRoot, i + 2, 'table separator is invalid');
      }
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const cells = lines[i]
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
        if (cells.length !== headerCells.length || cells.some((c) => !c)) {
          failOverviewRecipe(overviewPath, changeRoot, i + 1, 'table row shape is invalid');
        }
        rows.push({ cells, line: i + 1 });
        i++;
      }
      if (rows.length === 0) {
        failOverviewRecipe(overviewPath, changeRoot, i + 1, 'table has no rows');
      }
      tables.set(currentSection, rows);
      currentSectionHasTable = true;
      i--;
      continue;
    }
    failOverviewRecipe(overviewPath, changeRoot, i + 1, 'free-form content is not permitted');
  }
  if (!headingOneSeen) failOverviewRecipe(overviewPath, changeRoot, 1, 'H1 title is missing');
  if (currentSection && !currentSectionHasTable) {
    failOverviewRecipe(overviewPath, changeRoot, lines.length, `section '${currentSection}' has no table`);
  }
  for (const req of ['canonical end entrypoints', 'progress totals']) {
    if (!tables.has(req)) {
      throw new ValidationError(`tasks/00-overview.md is missing required section '${req}'`);
    }
  }
  return tables;
}

function checkTaskOverview(tasksDir, graph, planRepresentations, taskEnds, changeRoot, sizeCandidates) {
  const overviewPath = path.join(tasksDir, '00-overview.md');
  const hasOverview = isFile(overviewPath);
  if (taskEnds.length === 2 && !hasOverview) {
    throw new ValidationError('two-end plan requires tasks/00-overview.md');
  }
  if (taskEnds.length !== 2 && hasOverview) {
    throw new ValidationError('tasks/00-overview.md is invalid for a single-end plan or a change without task plans');
  }
  if (!hasOverview) return null;

  sizeCandidates.add(normalizePath(overviewPath));
  const text = readText(overviewPath);
  if (ANY_CHECKBOX_RE.test(text)) {
    throw new ValidationError('tasks/00-overview.md contains a task checkbox');
  }
  const lines = splitLines(text);
  const tables = readOverviewTables(lines, overviewPath, changeRoot);

  const seenEnds = new Set();
  for (const row of tables.get('canonical end entrypoints')) {
    const [endDisplay, entryRaw, mode] = row.cells;
    if (endDisplay !== 'Backend' && endDisplay !== 'Frontend') {
      failOverviewRecipe(overviewPath, changeRoot, row.line, 'invalid end entrypoint row');
    }
    const end = endDisplay.toLowerCase();
    if (seenEnds.has(end)) throw new ValidationError(`overview duplicates end ${endDisplay}`);
    seenEnds.add(end);
    if (!planRepresentations[end]) throw new ValidationError(`overview contains extra end ${endDisplay}`);
    const entry = entryRaw.replace(/^`|`$/g, '');
    const expected = planRepresentations[end];
    if (entry !== expected.entry || mode !== expected.mode) {
      throw new ValidationError(
        `overview entry for ${endDisplay} is '${entry}' (${mode}), expected ${expected.entry} (${expected.mode})`,
      );
    }
  }
  for (const end of Object.keys(planRepresentations)) {
    if (!seenEnds.has(end)) throw new ValidationError(`overview is missing end ${end}`);
  }

  const progressSeen = new Set();
  for (const row of tables.get('progress totals')) {
    const [endDisplay, totalStr, completeStr, remStr] = row.cells;
    if (
      (endDisplay !== 'Backend' && endDisplay !== 'Frontend') ||
      ![totalStr, completeStr, remStr].every((s) => /^\d+$/.test(s))
    ) {
      failOverviewRecipe(overviewPath, changeRoot, row.line, 'invalid progress row');
    }
    const end = endDisplay.toLowerCase();
    if (progressSeen.has(end)) throw new ValidationError(`overview duplicates progress for ${endDisplay}`);
    progressSeen.add(end);
    const ids = Object.keys(graph.ownership).filter((id) => id.startsWith(`${end}-`));
    const complete = ids.filter((id) => graph.states[id]).length;
    if (
      Number(totalStr) !== ids.length ||
      Number(completeStr) !== complete ||
      Number(remStr) !== ids.length - complete
    ) {
      throw new ValidationError(`progress totals for ${endDisplay} do not match owner checkboxes`);
    }
  }
  for (const end of Object.keys(planRepresentations)) {
    if (!progressSeen.has(end)) throw new ValidationError(`overview is missing progress totals for ${end}`);
  }

  const derivedEdges = new Set();
  for (const [to, deps] of Object.entries(graph.dependencies)) {
    for (const from of deps) {
      if (from.split('-')[0] !== to.split('-')[0]) {
        derivedEdges.add(`${from}->${to}`);
      }
    }
  }
  const hasEdgeSection = tables.has('cross-end dependency edges');
  const hasStageSection = tables.has('cross-end execution stages');
  const edgeRows = hasEdgeSection ? tables.get('cross-end dependency edges') : [];
  const stageRows = hasStageSection ? tables.get('cross-end execution stages') : [];
  const declared = new Set();
  for (const row of edgeRows) {
    const from = row.cells[0].replace(/^`|`$/g, '').toLowerCase();
    const to = row.cells[1].replace(/^`|`$/g, '').toLowerCase();
    if (!/^(?:backend|frontend)-\d{3}$/.test(from) || !/^(?:backend|frontend)-\d{3}$/.test(to)) {
      failOverviewRecipe(overviewPath, changeRoot, row.line, 'invalid dependency edge task ID');
    }
    for (const id of [from, to]) {
      if (!Object.prototype.hasOwnProperty.call(graph.ownership, id)) {
        throw new ValidationError(`overview edge references unknown task ID ${id}`);
      }
    }
    if (from === to || from.split('-')[0] === to.split('-')[0]) {
      throw new ValidationError('overview dependency edge must connect different tasks from different ends');
    }
    const key = `${from}->${to}`;
    if (declared.has(key)) throw new ValidationError(`overview duplicates cross-end dependency edge ${key}`);
    declared.add(key);
  }
  for (const key of derivedEdges) {
    if (!declared.has(key)) throw new ValidationError(`overview is missing cross-end dependency edge ${key}`);
  }
  for (const key of declared) {
    if (!derivedEdges.has(key)) throw new ValidationError(`overview declares invalid cross-end dependency edge ${key}`);
  }
  if (derivedEdges.size === 0 && hasStageSection) {
    throw new ValidationError('overview declares cross-end execution stages without an owner-file cross-end dependency');
  }
  if (hasStageSection) {
    const taskStage = new Map();
    for (const row of stageRows) {
      if (!/^\d+$/.test(row.cells[0])) {
        failOverviewRecipe(overviewPath, changeRoot, row.line, 'stage must be numeric');
      }
      const stage = Number(row.cells[0]);
      const stageEvidence = `${row.cells[1]} ${row.cells[2]}`;
      const ids = [...stageEvidence.matchAll(/(?:backend|frontend)-\d{3}/gi)].map((m) => m[0].toLowerCase());
      if (ids.length === 0) {
        failOverviewRecipe(overviewPath, changeRoot, row.line, 'stage must name task IDs for a cross-end gate');
      }
      for (const id of ids) {
        if (!Object.prototype.hasOwnProperty.call(graph.ownership, id)) {
          throw new ValidationError(`overview stage references unknown task ID ${id}`);
        }
        if (taskStage.has(id)) {
          throw new ValidationError(`overview stage repeats task ID ${id}`);
        }
        taskStage.set(id, stage);
      }
    }
    for (const key of derivedEdges) {
      const [from, to] = key.split('->');
      if (!taskStage.has(from) || !taskStage.has(to) || taskStage.get(from) >= taskStage.get(to)) {
        throw new ValidationError(`overview stages do not order cross-end dependency ${key}`);
      }
    }
  }
  return { path: relToChange(changeRoot, overviewPath), derivedCrossEndEdges: [...derivedEdges] };
}

function collectMarkdownFiles(changeRoot, { includeRuntime = false } = {}) {
  const result = [];
  const stack = [changeRoot];
  while (stack.length > 0) {
    const dir = stack.pop();
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!includeRuntime && dir === changeRoot && RUNTIME_SUBDIRS.has(entry.name)) {
          continue;
        }
        stack.push(full);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
        result.push(normalizePath(full));
      }
    }
  }
  result.sort((a, b) => a.localeCompare(b));
  return result;
}

/**
 * Full canonical resolution + validation of a FeaturePilot change directory.
 */
export function inspectChangeArtifacts(
  changePath,
  { mode = 'Consumer', validateOverview = true, includeRuntime = false } = {},
) {
  if (!isDir(changePath)) {
    throw new ValidationError(`change directory does not exist: ${changePath}`);
  }
  const changeRoot = normalizePath(changePath);
  const sizeCandidates = new Set();
  const taskFileKinds = new Map();
  const taskEnds = [];
  const planRepresentations = {};
  const designRepresentations = {};
  const artifacts = {
    prd: null,
    proposal: null,
    design: { index: null, backend: null, frontend: null },
    tasks: { overview: null, backend: null, frontend: null },
  };

  checkStructuralConflicts(changeRoot);

  const defs = [
    { key: 'prd', label: 'PRD', file: 'prd.md', dir: 'prd' },
    { key: 'proposal', label: 'proposal', file: 'proposal.md', dir: 'proposal' },
    { key: 'backend', label: 'backend design', file: 'design/backend.md', dir: 'design/backend' },
    { key: 'frontend', label: 'frontend design', file: 'design/frontend.md', dir: 'design/frontend' },
  ];

  for (const def of defs) {
    const filePath = normalizePath(path.join(changeRoot, def.file));
    const dirPath = normalizePath(path.join(changeRoot, def.dir));
    const hasFile = isFile(filePath);
    const hasDir = isDir(dirPath);
    if (hasFile && hasDir) {
      throw new ValidationError(`${def.label} file and directory forms are mutually exclusive`);
    }
    let rows = [];
    let resolved = null;
    if (hasDir) {
      const idxPath = normalizePath(path.join(dirPath, '00-index.md'));
      if (!isFile(idxPath)) {
        throw new ValidationError(`${def.label} split directory is missing 00-index.md`);
      }
      rows = readFragmentManifest(idxPath, changeRoot);
      sizeCandidates.add(idxPath);
      for (const r of rows) sizeCandidates.add(r.path);
      resolved = {
        mode: 'split',
        entry: relToChange(changeRoot, idxPath),
        fragments: rows.map((r) => ({
          order: r.order,
          file: r.file,
          path: r.relativePath,
          kind: r.kind,
          owns: r.owns,
        })),
      };
    } else if (hasFile) {
      sizeCandidates.add(filePath);
      resolved = {
        mode: 'small',
        entry: relToChange(changeRoot, filePath),
        fragments: [],
      };
    }

    if (resolved) {
      const logicalText = hasFile
        ? readText(filePath)
        : rows.map((r) => readText(r.path)).join('\n');
      if (def.key === 'prd') {
        checkPrdLogicalTemplate(logicalText);
        artifacts.prd = resolved;
      } else if (def.key === 'proposal') {
        checkProposalLogicalTemplate(logicalText);
        artifacts.proposal = resolved;
      } else {
        designRepresentations[def.key] = { entry: resolved.entry, mode: resolved.mode };
        artifacts.design[def.key] = resolved;
      }
    }
  }

  const designIndexPath = normalizePath(path.join(changeRoot, 'design', '00-index.md'));
  checkDesignIndex(designIndexPath, designRepresentations, changeRoot, sizeCandidates);
  if (isFile(designIndexPath)) {
    artifacts.design.index = relToChange(changeRoot, designIndexPath);
  }

  const tasksDir = normalizePath(path.join(changeRoot, 'tasks'));
  const taskFiles = [];
  for (const end of ['backend', 'frontend']) {
    const stable = normalizePath(path.join(tasksDir, `plan-${end}.md`));
    const splitDir = normalizePath(path.join(tasksDir, end));
    const idxPath = normalizePath(path.join(splitDir, '00-index.md'));
    const hasFile = isFile(stable);
    const hasDir = isDir(splitDir);
    if (hasFile && hasDir) {
      throw new ValidationError(`${end} plan file and directory forms are mutually exclusive`);
    }
    let rows = [];
    if (hasDir) {
      if (!isFile(idxPath)) {
        throw new ValidationError(`${end} plan split directory is missing 00-index.md`);
      }
      rows = readFragmentManifest(idxPath, changeRoot);
      checkPlanManifestKinds(rows, end);
      sizeCandidates.add(idxPath);
      for (const r of rows) sizeCandidates.add(r.path);
      taskEnds.push(end);
      planRepresentations[end] = { entry: `tasks/${end}/00-index.md`, mode: 'split' };
      taskFiles.push(idxPath);
      taskFileKinds.set(idxPath, 'index');
      for (const r of rows) {
        taskFiles.push(r.path);
        taskFileKinds.set(r.path, r.kind.toLowerCase());
      }
      artifacts.tasks[end] = {
        mode: 'split',
        entry: `tasks/${end}/00-index.md`,
        fragments: rows.map((r) => ({
          order: r.order,
          file: r.file,
          path: r.relativePath,
          kind: r.kind,
          owns: r.owns,
        })),
      };
    } else if (hasFile) {
      taskEnds.push(end);
      planRepresentations[end] = { entry: `tasks/plan-${end}.md`, mode: 'small' };
      taskFiles.push(stable);
      taskFileKinds.set(stable, 'tasks');
      sizeCandidates.add(stable);
      artifacts.tasks[end] = {
        mode: 'small',
        entry: `tasks/plan-${end}.md`,
        fragments: [],
      };
    }
  }

  const graph = extractTaskGraph(taskFiles, taskFileKinds, changeRoot);
  const topoOrder = validateTaskDependencyGraph(graph);
  if (validateOverview) {
    artifacts.tasks.overview = checkTaskOverview(
      tasksDir,
      graph,
      planRepresentations,
      taskEnds,
      changeRoot,
      sizeCandidates,
    );
  } else if (isFile(path.join(tasksDir, '00-overview.md'))) {
    artifacts.tasks.overview = { path: 'tasks/00-overview.md' };
  }

  const allMd = collectMarkdownFiles(changeRoot, { includeRuntime });
  for (const mdPath of allMd) {
    sizeCandidates.add(mdPath);
    const text = readText(mdPath);
    if (new RegExp(TASK_CHECKBOX_RE.source, 'im').test(text)) {
      const kind = taskFileKinds.get(mdPath) || null;
      if (kind !== 'tasks') {
        throw new ValidationError(`task checkbox in non-task file: ${relToChange(changeRoot, mdPath)}`);
      }
    }
  }

  const fileMetrics = {};
  const sizeWarnings = [];
  for (const filePath of [...sizeCandidates].sort((a, b) => a.localeCompare(b))) {
    const metrics = getMetrics(filePath);
    const rel = relToChange(changeRoot, filePath);
    fileMetrics[rel] = metrics;
    if (metrics.lines > 500) {
      throw new ValidationError(`${rel} has ${metrics.lines} lines; maximum is 500`);
    }
    if (metrics.characters > 30000) {
      throw new ValidationError(`${rel} has ${metrics.characters} characters; maximum is 30000`);
    }
    if (metrics.lines > 400 || metrics.characters > 24000) {
      sizeWarnings.push(`${rel} approaches hard limit (${metrics.lines} lines / ${metrics.characters} chars)`);
    }
  }

  const progress = {};
  for (const end of ['backend', 'frontend']) {
    const ids = Object.keys(graph.ownership).filter((id) => id.startsWith(`${end}-`));
    if (ids.length > 0 || planRepresentations[end]) {
      const complete = ids.filter((id) => graph.states[id]).length;
      progress[end] = { total: ids.length, complete, remaining: ids.length - complete };
    }
  }

  const tasks = topoOrder.map((id) => ({
    id,
    owner: graph.ownerRelative[id],
    checked: graph.states[id],
    dependsOn: graph.dependencies[id],
    title: graph.titles[id],
  }));

  return {
    changeRoot,
    mode,
    artifacts,
    filesCount: sizeCandidates.size,
    fileMetrics,
    sizeWarnings,
    taskCount: tasks.length,
    tasks,
    topoOrder,
    progress,
    taskEnds,
    planRepresentations,
    graph,
  };
}

/**
 * Helper for other modules to read the manifest-ordered logical text of a canonical artifact.
 */
export function readLogicalArtifact(changePath, resolvedEntry) {
  if (!resolvedEntry) return null;
  const changeRoot = normalizePath(changePath);
  if (resolvedEntry.mode === 'small') {
    const p = normalizePath(path.join(changeRoot, resolvedEntry.entry));
    return { files: [resolvedEntry.entry], text: readText(p) };
  }
  const files = resolvedEntry.fragments.map((f) => f.path);
  const text = files.map((rel) => readText(path.join(changeRoot, rel))).join('\n');
  return { files, text };
}

function handleResolve({ flags }) {
  const change = getStringFlag(flags, 'change', { required: true });
  const includeRuntime = getBoolFlag(flags, 'include-runtime', false);
  const info = inspectChangeArtifacts(change, { mode: 'Consumer', includeRuntime });
  return makeResult({
    ok: true,
    status: 'pass',
    summary: `Resolved change artifacts: ${info.filesCount} files, ${info.taskCount} tasks`,
    data: {
      changeRoot: info.changeRoot,
      artifacts: info.artifacts,
      progress: info.progress,
      tasks: info.tasks,
      fileMetrics: info.fileMetrics,
    },
    warnings: info.sizeWarnings,
  });
}

function handleValidate({ flags }) {
  const change = getStringFlag(flags, 'change', { required: true });
  const modeRaw = getStringFlag(flags, 'mode', { defaultValue: 'Consumer' });
  const mode = modeRaw.toLowerCase() === 'producer' ? 'Producer' : 'Consumer';
  const includeRuntime = getBoolFlag(flags, 'include-runtime', false);
  const info = inspectChangeArtifacts(change, { mode, includeRuntime });
  return makeResult({
    ok: true,
    status: 'pass',
    summary: `Artifact layout valid: mode=${mode}; files=${info.filesCount}; tasks=${info.taskCount}.`,
    data: {
      mode,
      files: info.filesCount,
      tasks: info.taskCount,
      progress: info.progress,
      artifacts: info.artifacts,
    },
    warnings: info.sizeWarnings,
  });
}

function handleSyncOverview({ flags }) {
  const change = getStringFlag(flags, 'change', { required: true });
  const apply = getBoolFlag(flags, 'apply', false);
  const info = inspectChangeArtifacts(change, { mode: 'Consumer', validateOverview: false });
  if (info.taskEnds.length !== 2) {
    throw new ValidationError(
      `tasks/00-overview.md applies only to two-end plans (found ${info.taskEnds.length} end(s))`,
    );
  }
  const overviewPath = path.join(info.changeRoot, 'tasks', '00-overview.md');
  if (!isFile(overviewPath)) {
    throw new ValidationError('tasks/00-overview.md does not exist; create it from template first');
  }
  const original = readText(overviewPath);
  const lines = splitLines(original);
  let inProgress = false;
  const changes = [];
  const updatedLines = lines.map((line) => {
    const trimmed = line.trim();
    if (/^##\s+Progress Totals\s*$/i.test(trimmed)) {
      inProgress = true;
      return line;
    }
    if (inProgress && /^##\s+/.test(trimmed)) {
      inProgress = false;
      return line;
    }
    if (inProgress && trimmed.startsWith('|')) {
      const cells = trimmed
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim());
      if (cells.length === 4 && (cells[0] === 'Backend' || cells[0] === 'Frontend')) {
        const end = cells[0].toLowerCase();
        const stats = info.progress[end] || { total: 0, complete: 0, remaining: 0 };
        const newLine = `| ${cells[0]} | ${stats.total} | ${stats.complete} | ${stats.remaining} |`;
        if (trimmed !== newLine) {
          changes.push({ end: cells[0], before: trimmed, after: newLine });
        }
        return newLine;
      }
    }
    return line;
  });

  const nextContent = `${updatedLines.join('\n')}\n`;
  if (apply && changes.length > 0) {
    writeTextUtf8(overviewPath, nextContent);
    // Re-validate full layout after applying progress sync
    inspectChangeArtifacts(info.changeRoot, { mode: 'Consumer', validateOverview: true });
  }
  return makeResult({
    ok: true,
    status: apply ? (changes.length ? 'updated' : 'unchanged') : (changes.length ? 'drift' : 'in-sync'),
    summary:
      changes.length === 0
        ? 'Overview progress totals already match owner checkboxes.'
        : apply
          ? `Updated ${changes.length} overview progress row(s).`
          : `Found ${changes.length} overview progress mismatch(es); re-run with --apply to update.`,
    data: {
      overviewPath: 'tasks/00-overview.md',
      applied: apply && changes.length > 0,
      progress: info.progress,
      changes,
    },
  });
}

function handleNextTask({ flags }) {
  const change = getStringFlag(flags, 'change', { required: true });
  const info = inspectChangeArtifacts(change, { mode: 'Consumer' });
  const completedSet = new Set(info.tasks.filter((t) => t.checked).map((t) => t.id));
  const pending = info.tasks.filter((t) => !t.checked);
  const eligible = pending.filter((t) => t.dependsOn.every((dep) => completedSet.has(dep)));
  const waiting = pending
    .filter((t) => !t.dependsOn.every((dep) => completedSet.has(dep)))
    .map((t) => ({
      id: t.id,
      owner: t.owner,
      unmetDependencies: t.dependsOn.filter((dep) => !completedSet.has(dep)),
    }));
  return makeResult({
    ok: true,
    status: pending.length === 0 ? 'all-complete' : eligible.length > 0 ? 'ready' : 'blocked',
    summary:
      pending.length === 0
        ? `All ${info.taskCount} tasks are checked complete.`
        : eligible.length > 0
          ? `Next eligible task: ${eligible[0].id} (${eligible[0].owner}); ${pending.length} remaining.`
          : `No eligible tasks among ${pending.length} remaining.`,
    data: {
      next: eligible[0] || null,
      eligible,
      waiting,
      progress: info.progress,
      completedCount: completedSet.size,
      remainingCount: pending.length,
    },
  });
}

export const COMMANDS = {
  resolve: handleResolve,
  validate: handleValidate,
  'sync-overview': handleSyncOverview,
  'next-task': handleNextTask,
};
