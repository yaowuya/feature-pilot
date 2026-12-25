import fs from 'node:fs';
import path from 'node:path';
import {
  ValidationError,
  execSafe,
  findGitRoot,
  getBoolFlag,
  getListFlag,
  getStringFlag,
  isDir,
  isFile,
  makeResult,
  normalizePath,
  readText,
  splitLines,
  toPosixPath,
} from './common.mjs';
import { inspectChangeArtifacts, readLogicalArtifact } from './artifact.mjs';

const VALID_PHASES = new Set([
  'N/A-direct',
  'pending-dispatch',
  'review-completed',
  'result-committed',
  'fixing',
  'complete',
]);

const MAX_SIBLING_CANDIDATES = 8;

function git(args, cwd) {
  return execSafe('git', args, { cwd, allowNonZero: true });
}

function parsePorcelainPaths(stdout) {
  if (!stdout) return [];
  const entries = stdout.split('\0').filter(Boolean);
  const paths = [];
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const status = entry.slice(0, 2);
    const p = entry.slice(3);
    paths.push({ status, path: toPosixPath(p) });
    if (status[0] === 'R' || status[0] === 'C') i++;
  }
  return paths;
}

function isAllowedPendingEvidencePath(p, changeRelPrefix) {
  const norm = toPosixPath(p);
  return (
    norm === `${changeRelPrefix}/.fp-execute/packages/final-review-package.md` ||
    norm === `${changeRelPrefix}/.fp-execute/progress.md`
  );
}

function isAllowedResultEvidencePath(p, changeRelPrefix) {
  const norm = toPosixPath(p);
  return (
    norm === `${changeRelPrefix}/.fp-execute/progress.md` ||
    (norm.startsWith(`${changeRelPrefix}/.fp-execute/reviews/`) && norm.endsWith('-final-review.md'))
  );
}

function isAllowedFixingPath(p, changeRelPrefix, allowedFixPaths) {
  const norm = toPosixPath(p);
  if (isAllowedResultEvidencePath(norm, changeRelPrefix)) return true;
  if (norm === `${changeRelPrefix}/.fp-execute/reports/final-review-fixes.md`) return true;
  if (norm.startsWith(`${changeRelPrefix}/.fp-execute/packages/`)) return true;
  if (allowedFixPaths.length === 0) return true; // If caller didn't pass explicit fix allowlist, report paths for review
  return allowedFixPaths.includes(norm);
}

function handleVerifyDispatch({ flags }) {
  const phase = getStringFlag(flags, 'phase', { required: true });
  if (!VALID_PHASES.has(phase)) {
    throw new ValidationError(`Invalid reviewPhase '${phase}'; expected one of: ${[...VALID_PHASES].join(', ')}`);
  }
  const change = getStringFlag(flags, 'change');
  const rootArg = getStringFlag(flags, 'root');
  const projectRoot = rootArg
    ? normalizePath(rootArg)
    : findGitRoot(change || process.cwd()) || normalizePath(process.cwd());
  const changeRelPrefix = change
    ? toPosixPath(path.relative(projectRoot, normalizePath(change))).replace(/\/+$/, '')
    : null;

  const targetHead = getStringFlag(flags, 'target-head', { required: true });
  const packageParent = getStringFlag(flags, 'package-parent', { required: true });
  const dispatchHeadArg = getStringFlag(flags, 'dispatch-head');
  const allowedFixPaths = getListFlag(flags, 'allowed-fix-paths').map(toPosixPath);

  const headRes = git(['rev-parse', 'HEAD'], projectRoot);
  if (!headRes.ok) {
    throw new ValidationError(`Failed to resolve git HEAD in ${projectRoot}: ${headRes.stderr}`);
  }
  const currentHead = headRes.stdout.trim();
  const statusRes = git(['status', '--porcelain=v1', '-z'], projectRoot);
  const dirtyEntries = parsePorcelainPaths(statusRes.stdout);
  const dirtyPaths = dirtyEntries.map((e) => e.path);

  const errors = [];
  const warnings = [];
  const checks = {
    phase,
    currentHead,
    reviewedTargetHead: targetHead,
    packageParentHead: packageParent,
    dispatchHead: dispatchHeadArg || null,
    workingTreeClean: dirtyPaths.length === 0,
    dirtyPaths,
  };

  if (phase === 'N/A-direct') {
    if (targetHead !== currentHead || packageParent !== currentHead) {
      errors.push(`direct mode requires reviewedTargetHead=packageParentHead=HEAD (${currentHead})`);
    }
    if (dirtyPaths.length > 0) {
      warnings.push(`working tree has ${dirtyPaths.length} dirty path(s); direct review cannot emit PASS`);
    }
    return makeResult({
      ok: errors.length === 0,
      status: errors.length === 0 ? 'pass' : 'blocked',
      summary: errors.length === 0 ? 'Direct review identity verified.' : `Direct review identity mismatch (${errors.length}).`,
      data: checks,
      errors,
      warnings,
    });
  }

  // SDD invariants shared by every SDD phase
  if (packageParent !== targetHead) {
    errors.push(`SDD requires packageParentHead (${packageParent}) == reviewedTargetHead (${targetHead})`);
  }

  const resolvedDispatchHead = phase === 'pending-dispatch' ? currentHead : dispatchHeadArg;
  if (!resolvedDispatchHead) {
    errors.push(`phase '${phase}' requires --dispatch-head`);
  }
  checks.dispatchHead = resolvedDispatchHead || null;
  checks.evidenceCommitHead = resolvedDispatchHead || null;

  if (resolvedDispatchHead) {
    // Independently check parent, commit count == 1, and allowed evidence-only delta
    const parentRes = git(['rev-parse', `${resolvedDispatchHead}^`], projectRoot);
    const parentSha = parentRes.ok ? parentRes.stdout.trim() : null;
    checks.dispatchParent = parentSha;
    if (parentSha !== packageParent) {
      errors.push(`dispatchHead^ (${parentSha || 'unavailable'}) != packageParentHead (${packageParent})`);
    }

    const countRes = git(['rev-list', '--count', `${packageParent}..${resolvedDispatchHead}`], projectRoot);
    const revCount = countRes.ok ? Number.parseInt(countRes.stdout.trim(), 10) : -1;
    checks.evidenceCommitCount = revCount;
    if (revCount !== 1) {
      errors.push(`rev-list --count packageParentHead..dispatchHead must be 1, got ${revCount}`);
    }

    const deltaRes = git(['diff', '--name-only', `${packageParent}..${resolvedDispatchHead}`], projectRoot);
    const deltaPaths = deltaRes.ok
      ? deltaRes.stdout
          .split(/\r?\n/)
          .map((s) => toPosixPath(s.trim()))
          .filter(Boolean)
      : [];
    checks.evidenceDeltaPaths = deltaPaths;
    if (changeRelPrefix) {
      const disallowed = deltaPaths.filter((p) => !isAllowedPendingEvidencePath(p, changeRelPrefix));
      if (disallowed.length > 0) {
        errors.push(`evidence-only commit contains disallowed path(s): ${disallowed.join(', ')}`);
      }
    }

    if (phase === 'pending-dispatch') {
      if (dirtyPaths.length > 0) {
        errors.push(`pending-dispatch requires CLEAN working tree, found dirty: ${dirtyPaths.join(', ')}`);
      }
    } else if (phase === 'review-completed') {
      if (resolvedDispatchHead !== currentHead) {
        errors.push(`review-completed requires historical dispatchHead (${resolvedDispatchHead}) == current HEAD (${currentHead})`);
      }
      if (changeRelPrefix) {
        const badDirty = dirtyPaths.filter((p) => !isAllowedResultEvidencePath(p, changeRelPrefix));
        if (badDirty.length > 0) {
          errors.push(`review-completed has disallowed dirty path(s): ${badDirty.join(', ')}`);
        }
      }
    } else {
      // result-committed, fixing, complete
      const ancRes = git(['merge-base', '--is-ancestor', resolvedDispatchHead, 'HEAD'], projectRoot);
      checks.dispatchIsAncestor = ancRes.ok;
      if (!ancRes.ok) {
        errors.push(`historical dispatchHead (${resolvedDispatchHead}) is not an ancestor of HEAD (${currentHead})`);
      }
      const succRes = git(['diff', '--name-only', `${resolvedDispatchHead}..HEAD`], projectRoot);
      const succPaths = succRes.ok
        ? succRes.stdout
            .split(/\r?\n/)
            .map((s) => toPosixPath(s.trim()))
            .filter(Boolean)
        : [];
      checks.successorPaths = succPaths;
      if (changeRelPrefix) {
        const badSucc =
          phase === 'fixing'
            ? succPaths.filter((p) => !isAllowedFixingPath(p, changeRelPrefix, allowedFixPaths))
            : succPaths.filter((p) => !isAllowedResultEvidencePath(p, changeRelPrefix));
        if (badSucc.length > 0) {
          errors.push(`phase '${phase}' has disallowed successor path(s) after dispatchHead: ${badSucc.join(', ')}`);
        }
      }
    }
  }

  return makeResult({
    ok: errors.length === 0,
    status: errors.length === 0 ? 'pass' : 'blocked',
    summary:
      errors.length === 0
        ? `SDD dispatch checks passed for phase '${phase}' (dispatchHead=${checks.dispatchHead}).`
        : `SDD dispatch checks BLOCKED for phase '${phase}': ${errors.length} violation(s).`,
    data: checks,
    errors,
    warnings,
  });
}

function extractDeclaredPathsFromText(text) {
  const found = new Set();
  // Match backticked repository-relative paths containing a slash and an extension or directory marker
  const backtickRe = /`([A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.@\[\]-]+)+\/?)`/g;
  for (const m of text.matchAll(backtickRe)) {
    const candidate = m[1].replace(/^\.\//, '');
    if (
      !candidate.startsWith('fp-docs/') &&
      !candidate.startsWith('http') &&
      !candidate.includes('*') &&
      !candidate.includes('<') &&
      !candidate.includes('>')
    ) {
      found.add(candidate);
    }
  }
  return found;
}

function extractOwnerFilesFromChange(changeRoot) {
  const declared = new Set();
  try {
    const info = inspectChangeArtifacts(changeRoot, { mode: 'Consumer', validateOverview: false });
    const entries = [
      info.artifacts.proposal,
      info.artifacts.design.backend,
      info.artifacts.design.frontend,
      info.artifacts.tasks.backend,
      info.artifacts.tasks.frontend,
    ].filter(Boolean);
    for (const entry of entries) {
      const logical = readLogicalArtifact(changeRoot, entry);
      if (logical) {
        for (const p of extractDeclaredPathsFromText(logical.text)) {
          declared.add(p);
        }
      }
    }
  } catch {
    // Fallback for malformed sibling change: do not guess ownership
    return null;
  }
  return declared;
}

function resolveBaseRef(changeRoot, projectRoot, explicitBase) {
  if (explicitBase) return explicitBase;
  const progressPath = path.join(changeRoot, '.fp-execute', 'progress.md');
  if (isFile(progressPath)) {
    const m = /^Base SHA:\s*`?([0-9a-f]{7,40})`?/im.exec(readText(progressPath));
    if (m) return m[1];
  }
  for (const ref of ['origin/master', 'origin/main', 'master', 'main']) {
    if (git(['rev-parse', '--verify', ref], projectRoot).ok) return ref;
  }
  return null;
}

function handleScopeInventory({ flags }) {
  const change = getStringFlag(flags, 'change', { required: true });
  const changeRoot = normalizePath(change);
  const slug = path.basename(changeRoot);
  const rootArg = getStringFlag(flags, 'root');
  const projectRoot = rootArg
    ? normalizePath(rootArg)
    : findGitRoot(changeRoot) || normalizePath(path.resolve(changeRoot, '..', '..', '..'));
  const headRef = getStringFlag(flags, 'head', { defaultValue: 'HEAD' });
  const baseRef = resolveBaseRef(changeRoot, projectRoot, getStringFlag(flags, 'base'));
  if (!baseRef) {
    throw new ValidationError('Unable to determine baseRef; specify --base explicitly');
  }

  const selectedDeclared = extractOwnerFilesFromChange(changeRoot) || new Set();
  const changeRelPrefix = toPosixPath(path.relative(projectRoot, changeRoot)).replace(/\/+$/, '');

  const diffRes = git(['diff', '--name-only', `${baseRef}...${headRef}`], projectRoot);
  const committedDiff = diffRes.ok
    ? diffRes.stdout
        .split(/\r?\n/)
        .map((s) => toPosixPath(s.trim()))
        .filter(Boolean)
    : [];
  const dirtyEntries = parsePorcelainPaths(git(['status', '--porcelain=v1', '-z'], projectRoot).stdout);
  const observedSet = new Set([...committedDiff, ...dirtyEntries.map((e) => e.path)]);

  const matrix = [];
  const unmappedObserved = [];

  for (const p of [...observedSet].sort()) {
    if (p.startsWith(`${changeRelPrefix}/`)) {
      matrix.push({
        declared: p,
        observed: p,
        mapping: 'mapped',
        classification: 'mapped-current',
        owner: slug,
        evidence: 'active change artifact',
      });
    } else if (selectedDeclared.has(p)) {
      matrix.push({
        declared: p,
        observed: p,
        mapping: 'mapped',
        classification: 'mapped-current',
        owner: slug,
        evidence: 'declared in canonical change artifacts',
      });
    } else {
      unmappedObserved.push(p);
    }
  }

  // Bounded Owner Discovery across direct sibling active changes only (never archive/history)
  const changesParent = path.dirname(changeRoot);
  const siblingSlugs = isDir(changesParent)
    ? fs
        .readdirSync(changesParent, { withFileTypes: true })
        .filter((e) => e.isDirectory() && e.name !== slug)
        .map((e) => e.name)
        .sort()
    : [];

  const siblingCache = new Map();
  const ownerDiscovery = [];

  for (const p of unmappedObserved) {
    const hits = [];
    for (const sib of siblingSlugs) {
      if (hits.length >= MAX_SIBLING_CANDIDATES) break;
      const sibDir = path.join(changesParent, sib);
      let sibFiles = siblingCache.get(sib);
      if (sibFiles === undefined) {
        sibFiles = extractOwnerFilesFromChange(sibDir);
        siblingCache.set(sib, sibFiles);
      }
      if (sibFiles && sibFiles.has(p)) {
        hits.push(sib);
      }
    }
    const classification =
      hits.length === 1 ? 'cross-change-only' : hits.length > 1 ? 'unowned/unmapped' : 'unowned/unmapped';
    const owner = hits.length === 1 ? hits[0] : 'unowned';
    ownerDiscovery.push({
      path: p,
      candidateLookup: `exact='${p}', hits=${hits.length}, budget=${MAX_SIBLING_CANDIDATES}`,
      canonicalProof: hits.length > 0 ? `matched sibling(s): ${hits.join(', ')}` : 'none',
      resolvedOwners: owner,
      classification,
    });
    matrix.push({
      declared: 'N/A',
      observed: p,
      mapping: hits.length === 1 ? 'mapped' : 'unmapped',
      classification,
      owner,
      evidence: hits.length === 1 ? `sibling active change ${hits[0]}` : 'no proven owner',
    });
  }

  // Declared paths missing from observed diff (check whether they exist on disk)
  for (const d of [...selectedDeclared].sort()) {
    if (!observedSet.has(d)) {
      const existsOnDisk = fs.existsSync(path.join(projectRoot, d));
      matrix.push({
        declared: d,
        observed: 'N/A',
        mapping: existsOnDisk ? 'declared' : 'missing',
        classification: existsOnDisk ? 'mapped-current' : 'missing',
        owner: slug,
        evidence: existsOnDisk ? 'exists in working tree (unchanged in diff)' : 'declared path missing from diff and disk',
      });
    }
  }

  const counts = matrix.reduce((acc, row) => {
    acc[row.classification] = (acc[row.classification] || 0) + 1;
    return acc;
  }, {});

  return makeResult({
    ok: true,
    status: (counts['unowned/unmapped'] || 0) > 0 || (counts.missing || 0) > 0 ? 'attention' : 'pass',
    summary: `Scope inventory for '${slug}' (${baseRef}...${headRef}): ${observedSet.size} observed, ${counts['mapped-current'] || 0} mapped-current, ${counts['cross-change-only'] || 0} cross-change-only, ${counts['unowned/unmapped'] || 0} unowned/unmapped, ${counts.missing || 0} missing.`,
    data: {
      slug,
      baseRef,
      headRef,
      counts,
      matrix,
      ownerDiscovery,
    },
  });
}

function handleProgressState({ flags }) {
  const change = getStringFlag(flags, 'change', { required: true });
  const changeRoot = normalizePath(change);
  const progressPath = path.join(changeRoot, '.fp-execute', 'progress.md');
  const layout = inspectChangeArtifacts(changeRoot, { mode: 'Consumer' });

  const state = {
    exists: isFile(progressPath),
    executionStrategy: null,
    sddContinuationMode: null,
    baseSha: null,
    finalReviewScope: {},
    taskReviewAttempts: {},
    completedInLedger: [],
    blockedEntries: [],
    mismatches: [],
  };
  const errors = [];
  const warnings = [];

  if (state.exists) {
    const text = readText(progressPath);
    const stratM = /^Execution strategy:\s*(.+)$/im.exec(text);
    const modeM = /^SDD continuation mode:\s*(.+)$/im.exec(text);
    const baseM = /^Base SHA:\s*`?([^\s`]+)`?/im.exec(text);
    state.executionStrategy = stratM ? stratM[1].trim() : null;
    state.sddContinuationMode = modeM ? modeM[1].trim() : null;
    state.baseSha = baseM ? baseM[1].trim() : null;

    if (
      state.executionStrategy === 'SDD' &&
      state.sddContinuationMode &&
      !['step-confirmation', 'automatic-continuation'].includes(state.sddContinuationMode)
    ) {
      errors.push(`invalid SDD continuation mode '${state.sddContinuationMode}'`);
    }

    // Parse Final Review Scope fields
    for (const field of [
      'reviewScopeId',
      'reviewAttempt',
      'maxReviewAttempts',
      'priorReviewPath',
      'priorFindingDispositions',
      'finalReviewPackage',
      'lastReviewedHead',
      'reviewedTargetHead',
      'packageParentHead',
      'evidenceCommitHead',
      'dispatchHead',
      'reviewPhase',
    ]) {
      const re = new RegExp(`^\\s*-\\s*${field}\\s*[:=]\\s*(.+)$`, 'im');
      const m = re.exec(text);
      if (m) state.finalReviewScope[field] = m[1].trim();
    }

    if (state.finalReviewScope.reviewAttempt !== undefined) {
      const attemptNum = Number.parseInt(state.finalReviewScope.reviewAttempt, 10);
      if (!Number.isNaN(attemptNum) && attemptNum > 3) {
        errors.push(`final reviewAttempt (${attemptNum}) exceeds maxReviewAttempts=3; attempt 4 is forbidden`);
      }
    }
    if (
      state.finalReviewScope.maxReviewAttempts &&
      state.finalReviewScope.maxReviewAttempts !== '3'
    ) {
      errors.push(`maxReviewAttempts must be 3, got '${state.finalReviewScope.maxReviewAttempts}'`);
    }

    // Parse Completed Evidence / Completed section
    const lines = splitLines(text);
    let sec = null;
    for (const line of lines) {
      const h2 = /^##\s+(.+)$/.exec(line.trim());
      if (h2) {
        sec = h2[1].trim().toLowerCase();
        continue;
      }
      if (sec === 'completed evidence' || sec === 'completed') {
        const m = /^-\s*`?((?:backend|frontend)-\d{3})`?\b/i.exec(line.trim());
        if (m) state.completedInLedger.push(m[1].toLowerCase());
      } else if (sec === 'blocked') {
        const trimmed = line.trim();
        if (trimmed.startsWith('-') && !/^-\s*None$/i.test(trimmed)) {
          state.blockedEntries.push(trimmed);
        }
      } else if (sec === 'events') {
        const evM = /review_attempt\s+.*task=((?:backend|frontend)-\d{3})\s+attempt=(\d+)\/(\d+)/i.exec(line);
        if (evM) {
          const tid = evM[1].toLowerCase();
          const att = Number.parseInt(evM[2], 10);
          state.taskReviewAttempts[tid] = Math.max(state.taskReviewAttempts[tid] || 0, att);
          if (att > 3) {
            errors.push(`task ${tid} review attempt (${att}) exceeds maximum 3`);
          }
        }
      }
    }

    // Reconcile ledger completed entries vs canonical owner checkboxes
    const ledgerSet = new Set(state.completedInLedger);
    for (const task of layout.tasks) {
      if (ledgerSet.has(task.id) && !task.checked) {
        state.mismatches.push({
          taskId: task.id,
          owner: task.owner,
          issue: 'ledger records completed, but unique owner checkbox is unchecked',
        });
        warnings.push(`mismatch on ${task.id}: ledger says completed, owner checkbox unchecked`);
      } else if (!ledgerSet.has(task.id) && task.checked) {
        state.mismatches.push({
          taskId: task.id,
          owner: task.owner,
          issue: 'owner checkbox is checked, but progress.md has no Completed entry',
        });
        warnings.push(`mismatch on ${task.id}: owner checkbox checked, missing from progress.md`);
      }
    }
  }

  return makeResult({
    ok: errors.length === 0,
    status: errors.length > 0 ? 'blocked' : state.mismatches.length > 0 ? 'mismatch' : 'pass',
    summary: !state.exists
      ? 'No .fp-execute/progress.md found; fresh execution state.'
      : `Progress state parsed (strategy=${state.executionStrategy || 'direct'}, mismatches=${state.mismatches.length}, blocked=${state.blockedEntries.length}).`,
    data: {
      ...state,
      progress: layout.progress,
      taskCount: layout.taskCount,
    },
    errors,
    warnings,
  });
}

function handleVisualDecision({ flags }) {
  const planned = getBoolFlag(flags, 'planned', false);
  if (!planned) {
    return makeResult({
      ok: true,
      status: 'pass',
      summary: 'Rule NO_VISUAL: no planned visual scope.',
      data: { ruleId: 'NO_VISUAL', disposition: 'N/A', combinedPassEligible: null },
    });
  }
  const coreTrustworthy = getBoolFlag(flags, 'core-trustworthy', true);
  const verdict = getStringFlag(flags, 'verdict', { required: true }).toUpperCase();
  const attemptRaw = getStringFlag(flags, 'attempt', { required: true });
  const attempt = Number.parseInt(attemptRaw, 10);
  const cosmetic = getBoolFlag(flags, 'cosmetic', false);

  if (![1, 2, 3].includes(attempt)) {
    throw new ValidationError(`Visual review attempt must be 1, 2, or 3 (got '${attemptRaw}'); attempt 4 is forbidden`);
  }
  if (!['PASS', 'FAIL', 'CANNOT_VERIFY'].includes(verdict)) {
    throw new ValidationError(`Invalid visual verdict '${verdict}'; expected PASS, FAIL, or CANNOT_VERIFY`);
  }

  let ruleId;
  let disposition;
  let combinedPassEligible;

  if (!coreTrustworthy) {
    ruleId = 'CORE_GAP';
    disposition = 'BLOCKER';
    combinedPassEligible = false;
  } else if (verdict === 'PASS') {
    ruleId = 'VISUAL_PASS';
    disposition = 'ELIGIBLE';
    combinedPassEligible = true;
  } else if (attempt === 1 || attempt === 2) {
    ruleId = 'RETRY_NONPASS';
    disposition = 'NON_PASS';
    combinedPassEligible = false;
  } else if (verdict === 'FAIL' && cosmetic) {
    ruleId = 'ATTEMPT3_COSMETIC';
    disposition = 'DEBT';
    combinedPassEligible = false;
  } else if (verdict === 'FAIL') {
    ruleId = 'ATTEMPT3_OTHER_FAIL';
    disposition = 'BLOCKER';
    combinedPassEligible = false;
  } else {
    ruleId = 'ATTEMPT3_OTHER_CANNOT_VERIFY';
    disposition = 'BLOCKER';
    combinedPassEligible = false;
  }

  return makeResult({
    ok: disposition !== 'BLOCKER',
    status: disposition.toLowerCase(),
    summary: `Rule ${ruleId}: disposition=${disposition}, combinedPassEligible=${combinedPassEligible}`,
    data: { ruleId, disposition, combinedPassEligible, attempt, verdict, coreTrustworthy, cosmetic },
    errors: disposition === 'BLOCKER' ? [`Visual gate BLOCKER (${ruleId})`] : [],
  });
}

export const COMMANDS = {
  'verify-dispatch': handleVerifyDispatch,
  'scope-inventory': handleScopeInventory,
  'progress-state': handleProgressState,
  'visual-decision': handleVisualDecision,
};
