import fs from 'node:fs';
import path from 'node:path';
import {
  ValidationError,
  execSafe,
  findGitRoot,
  getStringFlag,
  isDir,
  isFile,
  makeResult,
  normalizePath,
  readText,
  splitLines,
  toPosixRelative,
} from './common.mjs';
import { inspectChangeArtifacts } from './artifact.mjs';

const TERMINAL_STATUSES = new Set([
  'PRD-confirmed',
  'code-verified',
  'user-confirmed',
  'not-applicable',
]);

const FORBIDDEN_TOKEN_RE = /\b(?:placeholder|TBD|TODO|unknown)\b/i;
const GENERIC_USER_ANSWER_RE = /^(?:(?:P|D)-\d{3}\s*:\s*)?user answer$/i;
const SAMPLE_AUTH_RE = /<本次确认消息或等价明确授权>|sample authorization|待补充|待确认/i;

const EXACT_LEDGER_HEADER = 'ID|Decision|Source|Blocking|Status|Evidence / explicit confirmation';

const MANDATORY_DESIGN_SCOPES = [
  { key: 'architecture', pattern: /架构主线|整体架构/ },
  { key: 'core-objects', pattern: /核心对象|对象与职责/ },
  { key: 'risks', pattern: /风险/ },
  { key: 'verification', pattern: /验证方案|验证/ },
];

function extractHeadingBlock(text, headingRe) {
  const lines = splitLines(text);
  const blocks = [];
  for (let i = 0; i < lines.length; i++) {
    if (headingRe.test(lines[i].trim())) {
      const level = (lines[i].trim().match(/^(#+)/) || ['', '###'])[1].length;
      let end = lines.length;
      for (let j = i + 1; j < lines.length; j++) {
        const m = lines[j].trim().match(/^(#+)\s+/);
        if (m && m[1].length <= level) {
          end = j;
          break;
        }
      }
      blocks.push({ startLine: i + 1, endLine: end, lines: lines.slice(i + 1, end) });
    }
  }
  return blocks;
}

function parseMarkdownTable(lines) {
  const headerIdx = lines.findIndex((l) => l.trim().startsWith('|'));
  if (headerIdx < 0) return null;
  const headerCells = lines[headerIdx]
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
  if (headerIdx + 1 >= lines.length || !lines[headerIdx + 1].trim().startsWith('|')) {
    return null;
  }
  const rows = [];
  for (let i = headerIdx + 2; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed.startsWith('|')) break;
    const cells = trimmed
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((c) => c.trim());
    rows.push({ lineOffset: i + 1, cells });
  }
  return { headerCells, rows };
}

function stripBackticks(val) {
  return val.trim().replace(/^`|`$/g, '').trim();
}

function validateOwnerLedger(filePath, changeRoot, expectedPrefix, isDesign) {
  const rel = toPosixRelative(changeRoot, filePath);
  const text = readText(filePath);
  const errors = [];
  const warnings = [];

  const ledgerHeadingRe = isDesign
    ? /^###\s+Decision Ledger\s*$/
    : /^###\s+(?:Handoff\s+)?Decision Ledger\s*$/;
  const ledgerBlocks = extractHeadingBlock(text, ledgerHeadingRe);
  if (ledgerBlocks.length === 0) {
    return { found: false, file: rel, rows: [], errors, warnings };
  }
  if (ledgerBlocks.length > 1) {
    errors.push(`${rel}: duplicate Decision Ledger sections (${ledgerBlocks.length})`);
  }
  const table = parseMarkdownTable(ledgerBlocks[0].lines);
  if (!table) {
    errors.push(`${rel}: Decision Ledger is missing its Markdown table`);
    return { found: true, file: rel, rows: [], errors, warnings };
  }
  if (table.headerCells.join('|') !== EXACT_LEDGER_HEADER) {
    errors.push(`${rel}: Decision Ledger header must be '${EXACT_LEDGER_HEADER}', got '${table.headerCells.join('|')}'`);
  }
  if (table.rows.length === 0) {
    errors.push(`${rel}: Decision Ledger contains no decision rows`);
  }

  const parsedRows = [];
  const seenIds = new Set();
  const idRe = new RegExp(`^${expectedPrefix}-\\d{3}$`);

  for (const r of table.rows) {
    if (r.cells.length !== 6) {
      errors.push(`${rel}: Decision Ledger row has ${r.cells.length} columns (expected 6)`);
      continue;
    }
    const id = stripBackticks(r.cells[0]);
    const decision = r.cells[1];
    const source = r.cells[2];
    const blocking = stripBackticks(r.cells[3]).toLowerCase();
    const status = stripBackticks(r.cells[4]);
    const evidence = r.cells[5];

    if (!idRe.test(id)) {
      errors.push(`${rel}: invalid decision ID '${id}' (expected ${expectedPrefix}-NNN)`);
    }
    if (seenIds.has(id)) {
      errors.push(`${rel}: duplicate decision ID '${id}'`);
    }
    seenIds.add(id);

    if (!decision || FORBIDDEN_TOKEN_RE.test(decision)) {
      errors.push(`${rel}: ${id} has empty or placeholder Decision`);
    }
    if (!source || FORBIDDEN_TOKEN_RE.test(source) || GENERIC_USER_ANSWER_RE.test(source)) {
      errors.push(`${rel}: ${id} has missing, placeholder, or generic Source ('${source}')`);
    }
    if (blocking !== 'yes' && blocking !== 'no') {
      errors.push(`${rel}: ${id} Blocking must be yes or no, got '${r.cells[3]}'`);
    }
    if (status === 'needs-user-confirmation') {
      errors.push(`${rel}: ${id} persists non-terminal status 'needs-user-confirmation'`);
    } else if (!TERMINAL_STATUSES.has(status)) {
      errors.push(`${rel}: ${id} has unsupported status '${status}'`);
    }

    const cleanEvidence = stripBackticks(evidence);
    if (
      !cleanEvidence ||
      FORBIDDEN_TOKEN_RE.test(cleanEvidence) ||
      GENERIC_USER_ANSWER_RE.test(cleanEvidence) ||
      SAMPLE_AUTH_RE.test(cleanEvidence)
    ) {
      errors.push(`${rel}: ${id} has missing, placeholder, or generic Evidence ('${evidence}')`);
    } else if (status === 'user-confirmed') {
      if (/^user\s+confirmed$/i.test(cleanEvidence) || cleanEvidence.length < 6) {
        errors.push(`${rel}: ${id} user-confirmed Evidence must state concrete selected value and confirmation reference`);
      }
    }

    parsedRows.push({ id, decision, source, blocking: blocking === 'yes', status, evidence, owner: rel });
  }

  // Validate Pre-write Confirmation Evidence in the SAME owner file
  const evidenceBlocks = extractHeadingBlock(text, /^###\s+Pre-write Confirmation Evidence\s*$/);
  let coveredIds = [];
  let outstandingBlocking = null;
  let explicitAuth = null;
  let revisionsMerged = null;
  if (evidenceBlocks.length !== 1) {
    errors.push(`${rel}: requires exactly one '### Pre-write Confirmation Evidence' section (found ${evidenceBlocks.length})`);
  } else {
    const evText = evidenceBlocks[0].lines.join('\n');
    const covMatch = /^\s*-\s*Covered IDs:\s*(.+)$/im.exec(evText);
    const outMatch = /^\s*-\s*Outstanding blocking decisions:\s*(.+)$/im.exec(evText);
    const authMatch = /^\s*-\s*Explicit user authorization to write:\s*(.+)$/im.exec(evText);
    const revMatch = /^\s*-\s*Confirmed review revisions merged:\s*(.+)$/im.exec(evText);

    if (!covMatch) {
      errors.push(`${rel}: Pre-write Confirmation Evidence missing 'Covered IDs'`);
    } else {
      coveredIds = [...covMatch[1].matchAll(new RegExp(`${expectedPrefix}-\\d{3}`, 'g'))].map((m) => m[0]);
      const coveredSet = new Set(coveredIds);
      if (coveredIds.length !== coveredSet.size) {
        errors.push(`${rel}: Covered IDs contains duplicate entries`);
      }
      for (const id of seenIds) {
        if (!coveredSet.has(id)) errors.push(`${rel}: Covered IDs missing decision ID '${id}'`);
      }
      for (const id of coveredSet) {
        if (!seenIds.has(id)) errors.push(`${rel}: Covered IDs lists unknown decision ID '${id}'`);
      }
    }

    if (!outMatch) {
      errors.push(`${rel}: Pre-write Confirmation Evidence missing 'Outstanding blocking decisions'`);
    } else {
      outstandingBlocking = stripBackticks(outMatch[1]).toLowerCase();
      if (outstandingBlocking !== 'none') {
        errors.push(`${rel}: Outstanding blocking decisions must be 'none', got '${outMatch[1].trim()}'`);
      }
    }

    if (!authMatch) {
      errors.push(`${rel}: Pre-write Confirmation Evidence missing 'Explicit user authorization to write'`);
    } else {
      explicitAuth = stripBackticks(authMatch[1]);
      if (
        !explicitAuth ||
        FORBIDDEN_TOKEN_RE.test(explicitAuth) ||
        SAMPLE_AUTH_RE.test(explicitAuth) ||
        /^<.*>$/.test(explicitAuth) ||
        GENERIC_USER_ANSWER_RE.test(explicitAuth)
      ) {
        errors.push(`${rel}: Explicit user authorization to write is empty, sample, or placeholder ('${explicitAuth}')`);
      }
    }

    if (isDesign) {
      if (revMatch) {
        revisionsMerged = stripBackticks(revMatch[1]);
        if (!revisionsMerged || /^<.*>$/.test(revisionsMerged) || FORBIDDEN_TOKEN_RE.test(revisionsMerged)) {
          errors.push(`${rel}: Confirmed review revisions merged contains placeholder ('${revisionsMerged}')`);
        }
      } else {
        warnings.push(`${rel}: Pre-write Confirmation Evidence does not list 'Confirmed review revisions merged'`);
      }
    }
  }

  // For design owners, also validate 设计范围适用性 table if present (mandatory per design contract)
  let scopeApplicability = null;
  if (isDesign) {
    const scopeBlocks = extractHeadingBlock(text, /^###\s+设计范围适用性\s*$/);
    if (scopeBlocks.length === 0) {
      warnings.push(`${rel}: missing '### 设计范围适用性' section`);
    } else {
      const scopeTable = parseMarkdownTable(scopeBlocks[0].lines);
      if (!scopeTable || scopeTable.rows.length === 0) {
        errors.push(`${rel}: '### 设计范围适用性' is missing its applicability table`);
      } else {
        scopeApplicability = scopeTable.rows.map((r) => r.cells);
        const joinedFirstCols = scopeTable.rows.map((r) => r.cells[0] || '').join('\n');
        for (const req of MANDATORY_DESIGN_SCOPES) {
          if (!req.pattern.test(joinedFirstCols)) {
            errors.push(`${rel}: 设计范围适用性 missing mandatory scope '${req.key}'`);
          }
        }
      }
    }
  }

  return {
    found: true,
    file: rel,
    rows: parsedRows,
    coveredIds,
    outstandingBlocking,
    explicitAuth,
    revisionsMerged,
    scopeApplicability,
    errors,
    warnings,
  };
}

function getCandidateFilesForEntry(changeRoot, resolvedEntry) {
  if (!resolvedEntry) return [];
  if (resolvedEntry.mode === 'small') {
    return [normalizePath(path.join(changeRoot, resolvedEntry.entry))];
  }
  return resolvedEntry.fragments.map((f) => normalizePath(path.join(changeRoot, f.path)));
}

/** Validate persisted proposal or design Decision Ledger tables, cross-end uniqueness, and confirmation evidence. */
export function checkLedgerGate(changePath, stage) {
  const info = inspectChangeArtifacts(changePath, { mode: 'Consumer' });
  const errors = [];
  const warnings = [];
  const owners = [];

  if (stage === 'proposal') {
    if (!info.artifacts.proposal) {
      throw new ValidationError('No canonical proposal artifact found in change directory');
    }
    const files = getCandidateFilesForEntry(info.changeRoot, info.artifacts.proposal);
    for (const f of files) {
      const res = validateOwnerLedger(f, info.changeRoot, 'P', false);
      if (res.found) {
        owners.push(res);
        errors.push(...res.errors);
        warnings.push(...res.warnings);
      }
    }
    if (owners.length === 0) {
      errors.push('Proposal is missing Handoff Decision Ledger in its Impact owner');
    } else if (owners.length > 1) {
      errors.push(`Proposal must have exactly one Decision Ledger owner, found ${owners.length}`);
    }
  } else if (stage === 'design') {
    const ends = ['backend', 'frontend'].filter((e) => info.artifacts.design[e]);
    if (ends.length === 0) {
      throw new ValidationError('No canonical design artifacts found in change directory');
    }
    const globalDesignIds = new Map();
    for (const end of ends) {
      const files = getCandidateFilesForEntry(info.changeRoot, info.artifacts.design[end]);
      const endOwners = [];
      for (const f of files) {
        const res = validateOwnerLedger(f, info.changeRoot, 'D', true);
        if (res.found) {
          endOwners.push({ end, ...res });
          errors.push(...res.errors);
          warnings.push(...res.warnings);
          for (const row of res.rows) {
            if (globalDesignIds.has(row.id)) {
              errors.push(
                `Cross-end duplicate design decision ID '${row.id}' in ${res.file} and ${globalDesignIds.get(row.id)}`,
              );
            } else {
              globalDesignIds.set(row.id, res.file);
            }
          }
        }
      }
      if (endOwners.length === 0) {
        errors.push(`${end} design is missing Decision Ledger in its detailed owner`);
      } else if (endOwners.length > 1) {
        errors.push(`${end} design has multiple Decision Ledger owners (${endOwners.length}); expected 1`);
      }
      owners.push(...endOwners);
    }
  } else {
    throw new ValidationError(`Unsupported stage '${stage}'; expected proposal or design`);
  }

  const allRows = owners.flatMap((o) => o.rows);
  const stats = {
    total: allRows.length,
    blocking: allRows.filter((r) => r.blocking).length,
    nonBlocking: allRows.filter((r) => !r.blocking).length,
    byStatus: allRows.reduce((acc, r) => {
      acc[r.status] = (acc[r.status] || 0) + 1;
      return acc;
    }, {}),
    ids: allRows.map((r) => r.id),
  };

  return {
    ok: errors.length === 0,
    stage,
    owners: owners.map((o) => ({
      end: o.end || stage,
      file: o.file,
      coveredIds: o.coveredIds,
      outstandingBlocking: o.outstandingBlocking,
      revisionsMerged: o.revisionsMerged,
      rowCount: o.rows.length,
    })),
    stats,
    errors,
    warnings,
  };
}

function findLatestFinalReview(changeRoot) {
  const reviewsDir = path.join(changeRoot, '.fp-execute', 'reviews');
  if (!isDir(reviewsDir)) return null;
  const files = fs
    .readdirSync(reviewsDir, { withFileTypes: true })
    .filter((e) => e.isFile() && /^\d{8}-\d{4}-final-review\.md$/i.test(e.name))
    .map((e) => e.name)
    .sort((a, b) => b.localeCompare(a));
  if (files.length === 0) return null;
  const latestPath = path.join(reviewsDir, files[0]);
  return { name: files[0], path: latestPath, relativePath: toPosixRelative(changeRoot, latestPath) };
}

function parseFinalReviewGates(reportText) {
  const verdictMatch =
    /(?:^|\n)(?:#+\s*)?(?:\*\*)?Final Verdict(?:\*\*)?\s*[:：]\s*`?(PASS_WITH_NOTES|PASS|FAIL|BLOCKED)`?/i.exec(
      reportText,
    );
  const uiGateMatch =
    /(?:^|\n)(?:[-*]\s*)?(?:\*\*)?UI\/E2E Gate(?:\*\*)?\s*[:：]\s*`?(PASS|N\/A|FAIL|BLOCKED)`?/i.exec(
      reportText,
    );
  const figmaStatusMatch =
    /(?:^|\n)(?:[-*]\s*)?(?:\*\*)?Figma Completion Status(?:\*\*)?\s*[:：]\s*`?(COMPLETE|INCOMPLETE|BLOCKED)`?/i.exec(
      reportText,
    );
  const visualMatch =
    /(?:^|\n)(?:[-*]\s*)?(?:\*\*)?Visual evidence(?:\*\*)?\s*[:：]\s*`?(PASS|FAIL|CANNOT_VERIFY)`?/i.exec(
      reportText,
    );
  const targetHeadMatch =
    /(?:reviewedTargetHead|Target HEAD)\s*[:：|=]\s*`?([0-9a-f]{7,40})`?/i.exec(reportText);
  const hasMockViolation = /Mocked Core API\s*[:：|]\s*`?true`?/i.test(reportText);

  return {
    finalVerdict: verdictMatch ? verdictMatch[1].toUpperCase() : null,
    uiE2eGate: uiGateMatch ? uiGateMatch[1].toUpperCase() : null,
    figmaCompletionStatus: figmaStatusMatch ? figmaStatusMatch[1].toUpperCase() : null,
    visualEvidence: visualMatch ? visualMatch[1].toUpperCase() : null,
    reviewedTargetHead: targetHeadMatch ? targetHeadMatch[1] : null,
    hasMockViolation,
  };
}

function handleCheckLedger({ flags }) {
  const change = getStringFlag(flags, 'change', { required: true });
  const stage = getStringFlag(flags, 'stage', { required: true }).toLowerCase();
  const res = checkLedgerGate(change, stage);
  return makeResult({
    ok: res.ok,
    status: res.ok ? 'pass' : 'blocked',
    summary: res.ok
      ? `Decision Ledger valid for ${stage}: ${res.stats.total} terminal decision(s) (${res.stats.blocking} blocking).`
      : `Decision Ledger invalid for ${stage}: ${res.errors.length} issue(s).`,
    data: { stage: res.stage, owners: res.owners, stats: res.stats },
    errors: res.errors,
    warnings: res.warnings,
  });
}

function handleCheckArchive({ flags }) {
  const change = getStringFlag(flags, 'change', { required: true });
  const dateArg = getStringFlag(flags, 'date', {
    defaultValue: new Date().toISOString().slice(0, 10),
  });
  const changeRoot = normalizePath(change);
  const slug = path.basename(changeRoot);
  const explicitRoot = getStringFlag(flags, 'root');
  const projectRoot = explicitRoot
    ? normalizePath(explicitRoot)
    : findGitRoot(changeRoot) || normalizePath(path.resolve(changeRoot, '..', '..', '..'));

  const nonWaivableBlockers = [];
  const confirmableWarnings = [];

  // 1. Canonical artifact layout validation
  let layoutInfo = null;
  try {
    layoutInfo = inspectChangeArtifacts(changeRoot, { mode: 'Consumer' });
  } catch (err) {
    nonWaivableBlockers.push(`structural conflict: ${err.message}`);
  }

  // 2. Archive destination collision check
  const archiveTarget = path.join(projectRoot, 'fp-docs', 'archive', `${dateArg}-${slug}`);
  const archiveTargetRel = `fp-docs/archive/${dateArg}-${slug}/`;
  if (fs.existsSync(archiveTarget)) {
    nonWaivableBlockers.push(`archive destination already exists: ${archiveTargetRel}`);
  }

  // 3. Task checkbox & progress reconciliation
  const uncheckedTasks = layoutInfo ? layoutInfo.tasks.filter((t) => !t.checked).map((t) => t.id) : [];
  if (uncheckedTasks.length > 0) {
    confirmableWarnings.push(`unchecked task(s) remain in owner files: ${uncheckedTasks.join(', ')}`);
  }
  const progressPath = path.join(changeRoot, '.fp-execute', 'progress.md');
  let progressBlocked = false;
  if (isFile(progressPath)) {
    const progText = readText(progressPath);
    const blockedSec = extractHeadingBlock(progText, /^##\s+Blocked\s*$/);
    if (blockedSec.length > 0) {
      const body = blockedSec[0].lines
        .map((l) => l.trim())
        .filter((l) => l && !/^-\s*None$/i.test(l));
      if (body.length > 0) {
        progressBlocked = true;
        confirmableWarnings.push(`progress.md records active Blocked entries (${body.length})`);
      }
    }
  }

  // 4. Prototype existence & conflict check
  const hasLegacyProto = isFile(path.join(changeRoot, 'prototype.html'));
  const hasNativeProtoDir = isDir(path.join(changeRoot, 'prototype'));
  const hasNativeProtoManifest = isFile(path.join(changeRoot, 'prototype', 'manifest.json'));
  const prototype = {
    present: hasLegacyProto || hasNativeProtoDir,
    kind: hasLegacyProto && hasNativeProtoDir ? 'conflict' : hasNativeProtoDir ? 'native-dir' : hasLegacyProto ? 'legacy-html' : 'none',
    manifestPresent: hasNativeProtoManifest,
  };
  if (hasLegacyProto && hasNativeProtoDir) {
    nonWaivableBlockers.push('prototype-conflict: both prototype.html and prototype/ exist');
  } else if (hasNativeProtoDir && !hasNativeProtoManifest) {
    nonWaivableBlockers.push('prototype-conflict: prototype/ directory is missing manifest.json');
  }

  // 5. Latest final review report + UI/E2E & Figma non-waivable gates
  const latestReview = findLatestFinalReview(changeRoot);
  let reviewGates = null;
  let headFreshness = 'unknown';
  const currentHeadRes = execSafe('git', ['rev-parse', 'HEAD'], { cwd: projectRoot, allowNonZero: true });
  const currentHead = currentHeadRes.ok ? currentHeadRes.stdout.trim() : null;

  const hasFigmaArtifacts =
    isFile(path.join(changeRoot, '.fp-execute', 'figma-capabilities.md')) ||
    isFile(path.join(changeRoot, '.fp-execute', 'figma-preservation.md'));

  if (!latestReview) {
    nonWaivableBlockers.push('missing latest final review report under .fp-execute/reviews/YYYYMMDD-HHMM-final-review.md');
  } else {
    reviewGates = parseFinalReviewGates(readText(latestReview.path));
    if (reviewGates.finalVerdict === 'FAIL' || reviewGates.finalVerdict === 'BLOCKED') {
      nonWaivableBlockers.push(`latest final review verdict is ${reviewGates.finalVerdict}`);
    }
    if (!reviewGates.uiE2eGate) {
      nonWaivableBlockers.push('latest final review is missing UI/E2E Gate status');
    } else if (reviewGates.uiE2eGate === 'FAIL' || reviewGates.uiE2eGate === 'BLOCKED') {
      nonWaivableBlockers.push(`non-waivable UI/E2E Gate is ${reviewGates.uiE2eGate}`);
    }
    if (reviewGates.hasMockViolation) {
      nonWaivableBlockers.push('non-waivable Mocked Core API violation detected in final review');
    }
    if (hasFigmaArtifacts || reviewGates.figmaCompletionStatus) {
      if (reviewGates.figmaCompletionStatus !== 'COMPLETE') {
        nonWaivableBlockers.push(
          `non-waivable Figma Completion Status is ${reviewGates.figmaCompletionStatus || 'MISSING'} (requires COMPLETE)`,
        );
      }
    }
    if (currentHead && reviewGates.reviewedTargetHead) {
      headFreshness = currentHead.startsWith(reviewGates.reviewedTargetHead) ? 'matches-head' : 'head-moved';
      if (headFreshness === 'head-moved') {
        confirmableWarnings.push(
          `current HEAD (${currentHead.slice(0, 8)}) differs from final review target (${reviewGates.reviewedTargetHead.slice(0, 8)}); verify snapshot freshness`,
        );
      }
    }
  }

  const canArchive = nonWaivableBlockers.length === 0;
  return makeResult({
    ok: canArchive,
    status: canArchive ? 'ready-for-confirmation' : 'blocked',
    summary: canArchive
      ? `Archive pre-checks passed for '${slug}' (${confirmableWarnings.length} warning(s)); ready for user confirmation.`
      : `Archive BLOCKED for '${slug}': ${nonWaivableBlockers.length} non-waivable blocker(s).`,
    data: {
      slug,
      sourcePath: `fp-docs/changes/${slug}/`,
      archiveTarget: archiveTargetRel,
      canArchive,
      nonWaivableBlockers,
      confirmableWarnings,
      uncheckedTasks,
      progressBlocked,
      prototype,
      latestReview: latestReview ? latestReview.relativePath : null,
      reviewGates,
      currentHead,
      headFreshness,
      hasFigmaArtifacts,
    },
    errors: nonWaivableBlockers,
    warnings: confirmableWarnings,
  });
}

export const COMMANDS = {
  'check-ledger': handleCheckLedger,
  'check-archive': handleCheckArchive,
};
