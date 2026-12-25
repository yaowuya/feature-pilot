import fs from 'node:fs';
import path from 'node:path';
import {
  ValidationError,
  getStringFlag,
  isDir,
  isFile,
  makeResult,
  normalizePath,
  readText,
  splitLines,
  toPosixRelative,
  walkFiles,
} from './common.mjs';

const MODULE_REVIEW_REQUIRED_FILES = [
  'review.md',
  'scope.md',
  'baseline.md',
  'waves.md',
  'summary.md',
  '.fp-module-review/progress.md',
];

const MODULE_REVIEW_STATES = new Set([
  'SCOPING',
  'BASELINING',
  'REVIEWING',
  'TRIAGING',
  'WAITING_APPROVAL',
  'FIXING',
  'VERIFYING',
  'BLOCKED',
  'COMPLETE_WITH_AWAITING',
  'COMPLETE',
]);

const FINDING_STATES = new Set([
  'candidate',
  'confirmed',
  'rejected',
  'awaiting-user-confirmation',
  'approved',
  'fixed',
  'blocked',
]);

function parseCobertura(xmlText, metric) {
  const covTag = /<coverage\b([^>]+)>/i.exec(xmlText);
  if (!covTag) throw new ValidationError('Cobertura XML missing <coverage> root element');
  const attrs = covTag[1];
  const getAttr = (name) => {
    const m = new RegExp(`\\b${name}="([^"]+)"`).exec(attrs);
    return m ? Number(m[1]) : null;
  };
  let numerator;
  let denominator;
  if (metric === 'branch') {
    numerator = getAttr('branches-covered');
    denominator = getAttr('branches-valid');
  } else {
    numerator = getAttr('lines-covered');
    denominator = getAttr('lines-valid');
  }
  if (numerator === null || denominator === null || Number.isNaN(numerator) || Number.isNaN(denominator)) {
    throw new ValidationError(`Cobertura XML missing exact ${metric} counters`);
  }

  const gaps = [];
  const classRe = /<class\b[^>]*filename="([^"]+)"[^>]*>([\s\S]*?)<\/class>/gi;
  for (const m of xmlText.matchAll(classRe)) {
    const file = m[1];
    const body = m[2];
    const missed = [...body.matchAll(/<line\b[^>]*number="(\d+)"[^>]*hits="0"/gi)].map((l) => Number(l[1]));
    if (missed.length > 0) {
      gaps.push({ file, missedCount: missed.length, sampleLines: missed.slice(0, 15) });
    }
  }
  gaps.sort((a, b) => b.missedCount - a.missedCount);
  return { numerator, denominator, gaps: gaps.slice(0, 20) };
}

function parseLcov(lcovText, metric) {
  let numerator = 0;
  let denominator = 0;
  const gaps = [];
  let curFile = null;
  let curMissed = [];

  for (const rawLine of splitLines(lcovText)) {
    const line = rawLine.trim();
    if (line.startsWith('SF:')) {
      curFile = line.slice(3).trim();
      curMissed = [];
    } else if (line.startsWith('DA:') && metric === 'line') {
      const [ln, hits] = line.slice(3).split(',').map(Number);
      if (hits === 0) curMissed.push(ln);
    } else if (line.startsWith('LH:') && metric === 'line') {
      numerator += Number(line.slice(3));
    } else if (line.startsWith('LF:') && metric === 'line') {
      denominator += Number(line.slice(3));
    } else if (line.startsWith('BRH:') && metric === 'branch') {
      numerator += Number(line.slice(4));
    } else if (line.startsWith('BRF:') && metric === 'branch') {
      denominator += Number(line.slice(4));
    } else if (line.startsWith('FNH:') && metric === 'function') {
      numerator += Number(line.slice(4));
    } else if (line.startsWith('FNF:') && metric === 'function') {
      denominator += Number(line.slice(4));
    } else if (line === 'end_of_record') {
      if (curFile && curMissed.length > 0) {
        gaps.push({ file: curFile, missedCount: curMissed.length, sampleLines: curMissed.slice(0, 15) });
      }
      curFile = null;
      curMissed = [];
    }
  }
  gaps.sort((a, b) => b.missedCount - a.missedCount);
  return { numerator, denominator, gaps: gaps.slice(0, 20) };
}

function parseCoverageJson(jsonText, metric) {
  let data;
  try {
    data = JSON.parse(jsonText);
  } catch (err) {
    throw new ValidationError(`Invalid coverage JSON: ${err.message}`);
  }
  // coverage.py JSON format
  if (data.totals && typeof data.totals === 'object') {
    const t = data.totals;
    let numerator;
    let denominator;
    if (metric === 'branch') {
      numerator = Number(t.covered_branches);
      denominator = Number(t.num_branches);
    } else {
      numerator = Number(t.covered_lines);
      denominator = Number(t.num_statements);
    }
    if (Number.isNaN(numerator) || Number.isNaN(denominator)) {
      throw new ValidationError(`coverage.py JSON missing exact ${metric} counters`);
    }
    const gaps = [];
    for (const [file, info] of Object.entries(data.files || {})) {
      const missing = Array.isArray(info.missing_lines) ? info.missing_lines : [];
      if (missing.length > 0) {
        gaps.push({ file, missedCount: missing.length, sampleLines: missing.slice(0, 15) });
      }
    }
    gaps.sort((a, b) => b.missedCount - a.missedCount);
    return { numerator, denominator, gaps: gaps.slice(0, 20) };
  }
  // Istanbul / c8 coverage-summary.json format
  if (data.total && typeof data.total === 'object') {
    const keyMap = { line: 'lines', branch: 'branches', statement: 'statements', function: 'functions' };
    const bucket = data.total[keyMap[metric] || 'lines'];
    if (!bucket || typeof bucket.covered !== 'number' || typeof bucket.total !== 'number') {
      throw new ValidationError(`Istanbul JSON missing exact ${metric} counters`);
    }
    const gaps = [];
    for (const [file, info] of Object.entries(data)) {
      if (file === 'total' || !info || typeof info !== 'object') continue;
      const b = info[keyMap[metric] || 'lines'];
      if (b && b.total - b.covered > 0) {
        gaps.push({ file, missedCount: b.total - b.covered, sampleLines: [] });
      }
    }
    gaps.sort((a, b) => b.missedCount - a.missedCount);
    return { numerator: bucket.covered, denominator: bucket.total, gaps: gaps.slice(0, 20) };
  }
  throw new ValidationError('Unrecognized coverage JSON format (expected coverage.py or Istanbul summary)');
}

function parseJacoco(xmlText, metric) {
  const typeMap = { line: 'LINE', branch: 'BRANCH', instruction: 'INSTRUCTION', function: 'METHOD' };
  const targetType = typeMap[metric] || 'LINE';
  // Use the last matching <counter> (report-level counter is at the end of JaCoCo XML)
  const matches = [
    ...xmlText.matchAll(
      new RegExp(`<counter\\s+type="${targetType}"\\s+missed="(\\d+)"\\s+covered="(\\d+)"\\s*/>`, 'gi'),
    ),
  ];
  if (matches.length === 0) {
    throw new ValidationError(`JaCoCo XML missing ${targetType} counter`);
  }
  const last = matches[matches.length - 1];
  const missed = Number(last[1]);
  const covered = Number(last[2]);
  return { numerator: covered, denominator: missed + covered, gaps: [] };
}

function handleCoverageParse({ flags }) {
  const format = getStringFlag(flags, 'format', { required: true }).toLowerCase();
  const file = normalizePath(getStringFlag(flags, 'file', { required: true }));
  const metric = getStringFlag(flags, 'metric', { defaultValue: 'line' }).toLowerCase();
  const targetRaw = getStringFlag(flags, 'target');
  const target = targetRaw !== undefined ? Number(targetRaw) : null;

  if (!isFile(file)) {
    throw new ValidationError(`Coverage report file not found: ${file}`);
  }
  if (target !== null && Number.isNaN(target)) {
    throw new ValidationError(`Invalid numeric --target: ${targetRaw}`);
  }

  const content = readText(file);
  let parsed;
  if (format === 'cobertura') parsed = parseCobertura(content, metric);
  else if (format === 'lcov') parsed = parseLcov(content, metric);
  else if (format === 'json') parsed = parseCoverageJson(content, metric);
  else if (format === 'jacoco') parsed = parseJacoco(content, metric);
  else throw new ValidationError(`Unsupported coverage format '${format}'; expected cobertura, lcov, json, or jacoco`);

  const exactPct = parsed.denominator === 0 ? 0 : (parsed.numerator * 100) / parsed.denominator;
  const meetsTarget = target === null ? null : exactPct >= target;

  return makeResult({
    ok: meetsTarget !== false,
    status: meetsTarget === null ? 'parsed' : meetsTarget ? 'meets-target' : 'below-target',
    summary: `Exact ${metric} coverage (${format}): ${parsed.numerator}/${parsed.denominator} = ${exactPct.toFixed(4)}%${target !== null ? ` (target ${target}%: ${meetsTarget ? 'PASS' : 'BELOW'})` : ''}.`,
    data: {
      format,
      metric,
      numerator: parsed.numerator,
      denominator: parsed.denominator,
      exactPct,
      target,
      meetsTarget,
      topGaps: parsed.gaps,
    },
  });
}

function handleNextId({ flags }) {
  const dir = normalizePath(getStringFlag(flags, 'dir', { required: true }));
  const prefix = getStringFlag(flags, 'prefix', { required: true });
  const pad = Number.parseInt(getStringFlag(flags, 'pad', { defaultValue: '3' }), 10);

  const normalizedPrefix = prefix.endsWith('-') || /^[A-Za-z]+-[A-Za-z]$/.test(prefix) ? prefix : `${prefix}-`;
  const escaped = normalizedPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`\\b${escaped}(\\d+)\\b`, 'g');

  let maxNum = 0;
  const seen = new Set();

  if (isDir(dir)) {
    const files = walkFiles(dir, { excludeDirs: new Set(['node_modules', '.git']) });
    for (const f of files) {
      for (const m of path.basename(f).matchAll(re)) {
        const n = Number.parseInt(m[1], 10);
        if (n > maxNum) maxNum = n;
        seen.add(`${normalizedPrefix}${m[1]}`);
      }
      if (f.toLowerCase().endsWith('.md')) {
        for (const m of readText(f).matchAll(re)) {
          const n = Number.parseInt(m[1], 10);
          if (n > maxNum) maxNum = n;
          seen.add(`${normalizedPrefix}${m[1]}`);
        }
      }
    }
  } else if (isFile(dir)) {
    for (const m of readText(dir).matchAll(re)) {
      const n = Number.parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
      seen.add(`${normalizedPrefix}${m[1]}`);
    }
  }

  const nextNum = maxNum + 1;
  const nextId = `${normalizedPrefix}${String(nextNum).padStart(pad, '0')}`;
  return makeResult({
    ok: true,
    status: 'ok',
    summary: `Next monotonic ID for prefix '${normalizedPrefix}': ${nextId} (highest existing: ${maxNum}).`,
    data: { prefix: normalizedPrefix, highestExisting: maxNum, nextId, existingCount: seen.size },
  });
}

function handleModuleReviewCheck({ flags }) {
  const ws = normalizePath(getStringFlag(flags, 'workspace', { required: true }));
  if (!isDir(ws)) {
    throw new ValidationError(`Module review workspace does not exist: ${ws}`);
  }

  const errors = [];
  const warnings = [];
  const missingFiles = [];

  for (const rel of MODULE_REVIEW_REQUIRED_FILES) {
    if (!isFile(path.join(ws, rel))) {
      missingFiles.push(rel);
      errors.push(`missing canonical module-review file: ${rel}`);
    }
  }

  let currentState = null;
  if (isFile(path.join(ws, 'review.md'))) {
    const revText = readText(path.join(ws, 'review.md'));
    const stM = /(?:Current state|State)\s*[:：]\s*`?([A-Z_]+)`?/i.exec(revText);
    currentState = stM ? stM[1].toUpperCase() : null;
    if (currentState && !MODULE_REVIEW_STATES.has(currentState)) {
      errors.push(`invalid lifecycle state in review.md: '${currentState}'`);
    }
  }

  const findingsDir = path.join(ws, 'findings');
  const findings = [];
  const seenNumbers = [];
  if (isDir(findingsDir)) {
    const files = fs
      .readdirSync(findingsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && e.name.endsWith('.md'))
      .map((e) => e.name)
      .sort();

    for (const name of files) {
      const m = /^MR-F(\d{3})\.md$/.exec(name);
      if (!m) {
        errors.push(`non-canonical finding filename under findings/: ${name}`);
        continue;
      }
      const num = Number.parseInt(m[1], 10);
      seenNumbers.push(num);
      const id = `MR-F${m[1]}`;
      const text = readText(path.join(findingsDir, name));
      const stateM = /^\s*[-*]?\s*(?:\*\*)?State(?:\*\*)?\s*[:：]\s*`?([a-z-]+)`?/im.exec(text);
      const state = stateM ? stateM[1].toLowerCase() : null;
      if (!state || !FINDING_STATES.has(state)) {
        errors.push(`${id}: missing or invalid State ('${state || 'missing'}')`);
      }
      findings.push({ id, file: toPosixRelative(ws, path.join(findingsDir, name)), state });
    }
  }

  const countsByState = findings.reduce((acc, f) => {
    const k = f.state || 'unknown';
    acc[k] = (acc[k] || 0) + 1;
    return acc;
  }, {});

  const nonTerminalForComplete = findings.filter((f) => f.state !== 'fixed' && f.state !== 'rejected');
  const nonTerminalForAwaiting = findings.filter(
    (f) => f.state !== 'fixed' && f.state !== 'rejected' && f.state !== 'awaiting-user-confirmation',
  );

  if (currentState === 'COMPLETE' && nonTerminalForComplete.length > 0) {
    errors.push(
      `state is COMPLETE but ${nonTerminalForComplete.length} finding(s) are not fixed/rejected: ${nonTerminalForComplete.map((f) => `${f.id}(${f.state})`).join(', ')}`,
    );
  }
  if (currentState === 'COMPLETE_WITH_AWAITING') {
    if (nonTerminalForAwaiting.length > 0) {
      errors.push(
        `state is COMPLETE_WITH_AWAITING but finding(s) remain in blocking states: ${nonTerminalForAwaiting.map((f) => `${f.id}(${f.state})`).join(', ')}`,
      );
    }
    if ((countsByState['awaiting-user-confirmation'] || 0) === 0) {
      warnings.push('state is COMPLETE_WITH_AWAITING but 0 findings are awaiting-user-confirmation');
    }
  }

  return makeResult({
    ok: errors.length === 0,
    status: errors.length === 0 ? 'pass' : 'blocked',
    summary: `Module review workspace check: state=${currentState || 'unknown'}, findings=${findings.length}, errors=${errors.length}.`,
    data: {
      workspace: ws,
      currentState,
      missingFiles,
      findingCount: findings.length,
      countsByState,
      findings,
      canComplete: errors.length === 0 && nonTerminalForComplete.length === 0,
      canCompleteWithAwaiting:
        errors.length === 0 &&
        nonTerminalForAwaiting.length === 0 &&
        (countsByState['awaiting-user-confirmation'] || 0) > 0,
    },
    errors,
    warnings,
  });
}

export const COMMANDS = {
  'coverage-parse': handleCoverageParse,
  'next-id': handleNextId,
  'module-review-check': handleModuleReviewCheck,
};
