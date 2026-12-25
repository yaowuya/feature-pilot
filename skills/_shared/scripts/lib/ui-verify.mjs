import fs from 'node:fs';
import path from 'node:path';
import {
  ValidationError,
  execSafe,
  findGitRoot,
  getListFlag,
  getStringFlag,
  isDir,
  isFile,
  makeResult,
  normalizePath,
  readText,
  resolveSafeRelativePath,
  sha256File,
  sha256Text,
  splitLines,
  toPosixPath,
  toPosixRelative,
  walkFiles,
} from './common.mjs';

const MOCK_VIOLATION_RULES = [
  { id: 'playwright-page-route', re: /\b(?:page|context)\.route\s*\(/ },
  { id: 'playwright-route-fulfill', re: /\broute\.(?:fulfill|abort)\s*\(/ },
  { id: 'msw-import-or-setup', re: /(?:from\s+['"]msw(?:\/[^'"]+)?['"]|\bsetup(?:Worker|Server)\s*\()/ },
  { id: 'cypress-intercept-or-fixture', re: /\bcy\.(?:intercept|fixture)\s*\(/ },
  { id: 'axios-or-fetch-mock', re: /\b(?:MockAdapter|fetchMock|nock)\s*\(/ },
];

const E2E_REQUIRED_FIELDS = [
  'Executed command',
  'Environment identity',
  'Destination',
  'Start',
  'End',
  'Attempts',
  'Test IDs',
  'Artifacts',
  'Coverage matrix reference',
  'Cleanup',
];

function handleHashInputs({ flags }) {
  const rootArg = getStringFlag(flags, 'root', { required: true });
  const root = normalizePath(rootArg);
  const files = getListFlag(flags, 'files');
  const captureJson = getStringFlag(flags, 'capture-json', { defaultValue: '{}' });
  const acceptanceJson = getStringFlag(flags, 'acceptance-json', { defaultValue: '{}' });

  if (files.length === 0) {
    throw new ValidationError('Provide at least one file via --files');
  }

  let captureObj;
  let acceptanceObj;
  try {
    captureObj = JSON.parse(captureJson);
    acceptanceObj = JSON.parse(acceptanceJson);
  } catch (err) {
    throw new ValidationError(`Invalid JSON in --capture-json or --acceptance-json: ${err.message}`);
  }

  const sortedFiles = [...new Set(files.map(toPosixPath))].sort((a, b) => a.localeCompare(b));
  const inventory = [];
  for (const rel of sortedFiles) {
    const full = resolveSafeRelativePath(root, rel, { allowRoot: false, blockProtected: true });
    if (!isFile(full)) {
      throw new ValidationError(`Render input file missing: ${rel}`);
    }
    inventory.push({ path: rel, sha256: sha256File(full) });
  }

  const canonicalPayload = JSON.stringify({
    renderInputs: inventory,
    captureInputs: captureObj,
    acceptanceInputs: acceptanceObj,
  });
  const inputFingerprint = sha256Text(canonicalPayload);

  return makeResult({
    ok: true,
    status: 'ok',
    summary: `Computed deterministic visual inputFingerprint (${inputFingerprint.slice(0, 12)}...) across ${inventory.length} file(s).`,
    data: {
      inputFingerprint,
      fileCount: inventory.length,
      renderInputs: inventory,
      captureInputs: captureObj,
      acceptanceInputs: acceptanceObj,
    },
  });
}

function handleCheckReuse({ flags }) {
  const root = normalizePath(getStringFlag(flags, 'root', { required: true }));
  const manifestPath = normalizePath(getStringFlag(flags, 'manifest', { required: true }));
  const reviewPath = normalizePath(getStringFlag(flags, 'review', { required: true }));
  const reviewedHead = getStringFlag(flags, 'reviewed-head');

  const errors = [];
  const warnings = [];

  if (!isFile(manifestPath)) errors.push(`Visual manifest missing: ${manifestPath}`);
  if (!isFile(reviewPath)) errors.push(`Original visual review missing: ${reviewPath}`);

  const caseDir = path.dirname(manifestPath);
  const artifactHashes = {};
  for (const name of ['manifest.md', 'reference.png', 'current.png', 'diff.png']) {
    const p = path.join(caseDir, name);
    if (isFile(p)) {
      artifactHashes[name] = sha256File(p);
    } else if (name !== 'diff.png') {
      errors.push(`Missing core visual artifact: ${name}`);
    }
  }

  let hasOriginalPass = false;
  let recordedReviewedHead = reviewedHead || null;
  let recordedFingerprint = null;
  if (isFile(reviewPath)) {
    const revText = readText(reviewPath);
    hasOriginalPass = /\bVISUAL_REVIEW_PASS\b/.test(revText);
    if (!hasOriginalPass) {
      errors.push('Original visual review does not record VISUAL_REVIEW_PASS (FAIL/CANNOT_VERIFY cannot be reused)');
    }
    const headM = /Reviewed HEAD\s*[:：]\s*`?([0-9a-f]{7,40})`?/i.exec(revText);
    if (headM && !recordedReviewedHead) recordedReviewedHead = headM[1];
    const fpM = /Input (?:snapshot reference \/ SHA-256|fingerprint)\s*[:：]\s*`?([0-9a-f]{64})`?/i.exec(revText);
    if (fpM) recordedFingerprint = fpM[1].toLowerCase();

    // Verify any recorded artifact SHA-256 values inside the review still match disk bytes
    for (const [name, actualHash] of Object.entries(artifactHashes)) {
      const hashRe = new RegExp(`${name.replace('.', '\\.')}[^\\r\\n]*?([0-9a-f]{64})`, 'i');
      const m = hashRe.exec(revText);
      if (m && m[1].toLowerCase() !== actualHash) {
        errors.push(`Artifact hash mismatch for ${name}: review recorded ${m[1].slice(0, 12)}, disk has ${actualHash.slice(0, 12)}`);
      }
    }
  }

  let currentHead = null;
  let changedSinceReviewedHead = [];
  let dirtyPaths = [];
  const gitRoot = findGitRoot(root);
  if (gitRoot) {
    const hRes = execSafe('git', ['rev-parse', 'HEAD'], { cwd: gitRoot, allowNonZero: true });
    if (hRes.ok) currentHead = hRes.stdout.trim();
    if (recordedReviewedHead) {
      const diffRes = execSafe('git', ['diff', '--name-only', `${recordedReviewedHead}..HEAD`], {
        cwd: gitRoot,
        allowNonZero: true,
      });
      if (diffRes.ok) {
        changedSinceReviewedHead = diffRes.stdout
          .split(/\r?\n/)
          .map((s) => toPosixPath(s.trim()))
          .filter(Boolean);
      }
    }
    const stRes = execSafe('git', ['status', '--porcelain=v1'], { cwd: gitRoot, allowNonZero: true });
    if (stRes.ok) {
      dirtyPaths = stRes.stdout
        .split(/\r?\n/)
        .map((l) => toPosixPath(l.slice(3).trim()))
        .filter(Boolean);
    }
  }

  const nonAuditChanges = [...new Set([...changedSinceReviewedHead, ...dirtyPaths])].filter(
    (p) => !/\.fp-execute\/(?:progress\.md|reviews\/|packages\/|reports\/)/.test(p),
  );

  let decision = 'eligible_for_retention';
  if (errors.length > 0) {
    decision = 'fresh-review-required';
  } else if (!recordedFingerprint) {
    decision = 'fresh-review-required';
    warnings.push('Original review lacks an Input fingerprint SHA-256; cross-HEAD retention disabled');
  } else if (nonAuditChanges.length > 0) {
    decision = 'fresh-review-required';
    warnings.push(`${nonAuditChanges.length} non-audit changed/dirty path(s) require exclusion proof or fresh review`);
  }

  return makeResult({
    ok: errors.length === 0,
    status: decision,
    summary: `Visual reuse check: ${decision} (runtime_check_required=true, nonAuditChanges=${nonAuditChanges.length}).`,
    data: {
      decision,
      runtime_check_required: true,
      hasOriginalPass,
      recordedReviewedHead,
      currentHead,
      recordedFingerprint,
      artifactHashes,
      changedSinceReviewedHead,
      dirtyPaths,
      nonAuditChanges,
    },
    errors,
    warnings,
  });
}

function handleScanMocks({ flags }) {
  const rootArg = getStringFlag(flags, 'root');
  const root = rootArg ? normalizePath(rootArg) : normalizePath(process.cwd());
  const rawPaths = getListFlag(flags, 'paths');
  if (rawPaths.length === 0) {
    throw new ValidationError('Provide one or more file/directory paths via --paths');
  }

  const filesToScan = [];
  for (const p of rawPaths) {
    const resolved = path.isAbsolute(p) ? normalizePath(p) : normalizePath(path.join(root, p));
    if (isFile(resolved)) {
      filesToScan.push(resolved);
    } else if (isDir(resolved)) {
      filesToScan.push(
        ...walkFiles(resolved, {
          excludeDirs: new Set(['node_modules', '.git', 'dist']),
          filter: (_, name) => /\.(?:js|jsx|ts|tsx|mjs|cjs|py)$/i.test(name),
        }),
      );
    }
  }

  const violations = [];
  for (const f of filesToScan) {
    const lines = splitLines(readText(f));
    const displayPath = toPosixPath(path.relative(root, f) || f);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/^\s*(?:\/\/|#|\*)/.test(line)) continue;
      for (const rule of MOCK_VIOLATION_RULES) {
        if (rule.re.test(line)) {
          violations.push({
            file: displayPath,
            line: i + 1,
            rule: rule.id,
            snippet: line.trim().slice(0, 140),
          });
        }
      }
    }
  }

  return makeResult({
    ok: violations.length === 0,
    status: violations.length === 0 ? 'clean' : 'mock-violation',
    summary:
      violations.length === 0
        ? `Zero-mock scan clean across ${filesToScan.length} file(s).`
        : `Zero-mock VIOLATION: ${violations.length} forbidden stub/intercept pattern(s) found.`,
    data: { scannedFiles: filesToScan.length, violations },
    errors: violations.map((v) => `${v.file}:${v.line} [${v.rule}] ${v.snippet}`),
  });
}

function handleCheckEvidence({ flags }) {
  const change = normalizePath(getStringFlag(flags, 'change', { required: true }));
  const visualRoot = path.join(change, '.fp-execute', 'visual');
  const e2eRoot = path.join(change, '.fp-execute', 'e2e');

  const visualCases = [];
  const e2eCases = [];
  const errors = [];

  if (isDir(visualRoot)) {
    for (const taskEntry of fs.readdirSync(visualRoot, { withFileTypes: true }).filter((e) => e.isDirectory())) {
      const taskDir = path.join(visualRoot, taskEntry.name);
      for (const caseEntry of fs.readdirSync(taskDir, { withFileTypes: true }).filter((e) => e.isDirectory())) {
        const caseDir = path.join(taskDir, caseEntry.name);
        const hasManifest = isFile(path.join(caseDir, 'manifest.md'));
        const hasRef = isFile(path.join(caseDir, 'reference.png'));
        const hasCur = isFile(path.join(caseDir, 'current.png'));
        const hasDiff = isFile(path.join(caseDir, 'diff.png'));
        const caseId = `${taskEntry.name}/${caseEntry.name}`;
        if (!hasManifest) errors.push(`visual/${caseId}: missing manifest.md`);
        if (!hasRef) errors.push(`visual/${caseId}: missing reference.png`);
        if (!hasCur) errors.push(`visual/${caseId}: missing current.png`);
        visualCases.push({ taskId: taskEntry.name, caseId: caseEntry.name, hasManifest, hasRef, hasCur, hasDiff });
      }
    }
  }

  if (isDir(e2eRoot)) {
    for (const taskEntry of fs.readdirSync(e2eRoot, { withFileTypes: true }).filter((e) => e.isDirectory())) {
      const taskDir = path.join(e2eRoot, taskEntry.name);
      for (const caseEntry of fs.readdirSync(taskDir, { withFileTypes: true }).filter((e) => e.isDirectory())) {
        const caseDir = path.join(taskDir, caseEntry.name);
        const caseKey = `${taskEntry.name}/${caseEntry.name}`;
        const matrixPath = path.join(caseDir, 'coverage-matrix.md');
        const resultPath = path.join(caseDir, 'e2e-result.md');
        const hasMatrix = isFile(matrixPath);
        const hasResult = isFile(resultPath);
        if (!hasMatrix) errors.push(`e2e/${caseKey}: missing canonical coverage-matrix.md`);

        let blockedRows = 0;
        if (hasMatrix) {
          const matText = readText(matrixPath);
          const blockedMatches = matText.match(/\|\s*`?BLOCKED`?\s*\|/g) || [];
          blockedRows = blockedMatches.length;
          if (blockedRows > 0) {
            errors.push(`e2e/${caseKey}: coverage-matrix.md has ${blockedRows} BLOCKED entry(s)`);
          }
        }

        const missingResultFields = [];
        let mockedCoreApi = null;
        if (hasResult) {
          const resText = readText(resultPath);
          for (const field of E2E_REQUIRED_FIELDS) {
            if (!new RegExp(field, 'i').test(resText)) {
              missingResultFields.push(field);
            }
          }
          const mockM = /Mocked Core API\s*[:：]\s*`?(true|false|N\/A)`?/i.exec(resText);
          mockedCoreApi = mockM ? mockM[1].toLowerCase() : null;
          if (mockedCoreApi === 'true') {
            errors.push(`e2e/${caseKey}: Mocked Core API is true (zero-mock violation)`);
          }
          if (missingResultFields.length > 0) {
            errors.push(`e2e/${caseKey}: e2e-result.md missing field(s): ${missingResultFields.join(', ')}`);
          }
        }

        e2eCases.push({
          taskId: taskEntry.name,
          caseId: caseEntry.name,
          hasMatrix,
          hasResult,
          blockedRows,
          mockedCoreApi,
          missingResultFields,
          matrixPath: toPosixRelative(change, matrixPath),
        });
      }
    }
  }

  return makeResult({
    ok: errors.length === 0,
    status: errors.length === 0 ? 'pass' : 'blocked',
    summary: `UI/E2E evidence check: ${visualCases.length} visual case(s), ${e2eCases.length} E2E case(s), ${errors.length} issue(s).`,
    data: { visualCases, e2eCases },
    errors,
  });
}

export const COMMANDS = {
  'hash-inputs': handleHashInputs,
  'check-reuse': handleCheckReuse,
  'scan-mocks': handleScanMocks,
  'check-evidence': handleCheckEvidence,
};
