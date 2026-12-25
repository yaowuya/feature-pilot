import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const FP_MJS = path.resolve(import.meta.dirname, '..', 'fp.mjs');

function runFp(args) {
  try {
    const out = execFileSync(process.execPath, [FP_MJS, ...args], { encoding: 'utf8' });
    return { code: 0, json: JSON.parse(out) };
  } catch (err) {
    return { code: err.status, json: JSON.parse(err.stdout.toString('utf8')) };
  }
}

function git(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

function writeFile(root, rel, content) {
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
}

test('review visual-decision implements all 7 exhaustive Rule IDs', () => {
  assert.equal(runFp(['review', 'visual-decision', '--planned', 'false']).json.data.ruleId, 'NO_VISUAL');
  assert.equal(
    runFp(['review', 'visual-decision', '--planned', 'true', '--core-trustworthy', 'false', '--verdict', 'PASS', '--attempt', '1']).json.data.ruleId,
    'CORE_GAP',
  );
  assert.equal(
    runFp(['review', 'visual-decision', '--planned', 'true', '--core-trustworthy', 'true', '--verdict', 'PASS', '--attempt', '1']).json.data.ruleId,
    'VISUAL_PASS',
  );
  assert.equal(
    runFp(['review', 'visual-decision', '--planned', 'true', '--core-trustworthy', 'true', '--verdict', 'FAIL', '--attempt', '2']).json.data.ruleId,
    'RETRY_NONPASS',
  );
  assert.equal(
    runFp(['review', 'visual-decision', '--planned', 'true', '--core-trustworthy', 'true', '--verdict', 'FAIL', '--attempt', '3', '--cosmetic', 'true']).json.data.ruleId,
    'ATTEMPT3_COSMETIC',
  );
  assert.equal(
    runFp(['review', 'visual-decision', '--planned', 'true', '--core-trustworthy', 'true', '--verdict', 'FAIL', '--attempt', '3', '--cosmetic', 'false']).json.data.ruleId,
    'ATTEMPT3_OTHER_FAIL',
  );
  assert.equal(
    runFp(['review', 'visual-decision', '--planned', 'true', '--core-trustworthy', 'true', '--verdict', 'CANNOT_VERIFY', '--attempt', '3']).json.data.ruleId,
    'ATTEMPT3_OTHER_CANNOT_VERIFY',
  );
  // Attempt 4 forbidden
  const att4 = runFp(['review', 'visual-decision', '--planned', 'true', '--verdict', 'PASS', '--attempt', '4']);
  assert.equal(att4.code, 2);
});

test('review verify-dispatch enforces SDD pending-dispatch and result-committed invariants', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-rev-git-'));
  try {
    git(['init', '-b', 'main'], tmp);
    git(['config', 'user.email', 'test@example.com'], tmp);
    git(['config', 'user.name', 'Test'], tmp);
    writeFile(tmp, 'src/app.js', 'export const a = 1;\n');
    git(['add', '.'], tmp);
    git(['commit', '-m', 'init'], tmp);

    const changeDir = path.join(tmp, 'fp-docs', 'changes', 'demo');
    writeFile(tmp, 'src/app.js', 'export const a = 2;\n');
    git(['add', '.'], tmp);
    git(['commit', '-m', 'impl'], tmp);
    const targetHead = git(['rev-parse', 'HEAD'], tmp);

    // Evidence-only commit
    writeFile(changeDir, '.fp-execute/packages/final-review-package.md', '# Package\n');
    writeFile(changeDir, '.fp-execute/progress.md', '# Progress\n');
    git(['add', '.'], tmp);
    git(['commit', '-m', 'evidence pkg'], tmp);
    const dispatchHead = git(['rev-parse', 'HEAD'], tmp);

    const pending = runFp([
      'review', 'verify-dispatch',
      '--phase', 'pending-dispatch',
      '--change', changeDir,
      '--root', tmp,
      '--target-head', targetHead,
      '--package-parent', targetHead,
    ]);
    assert.equal(pending.code, 0);
    assert.equal(pending.json.data.dispatchHead, dispatchHead);

    // Result commit containing only allowed report
    writeFile(changeDir, '.fp-execute/reviews/20261224-1200-final-review.md', '# Report\n');
    git(['add', '.'], tmp);
    git(['commit', '-m', 'review result'], tmp);

    const committed = runFp([
      'review', 'verify-dispatch',
      '--phase', 'result-committed',
      '--change', changeDir,
      '--root', tmp,
      '--target-head', targetHead,
      '--package-parent', targetHead,
      '--dispatch-head', dispatchHead,
    ]);
    assert.equal(committed.code, 0);

    // Product edit after result-committed must block 'complete'
    writeFile(tmp, 'src/app.js', 'export const a = 3;\n');
    git(['add', '.'], tmp);
    git(['commit', '-m', 'unexpected product edit'], tmp);
    const blocked = runFp([
      'review', 'verify-dispatch',
      '--phase', 'complete',
      '--change', changeDir,
      '--root', tmp,
      '--target-head', targetHead,
      '--package-parent', targetHead,
      '--dispatch-head', dispatchHead,
    ]);
    assert.equal(blocked.code, 2);
    assert.ok(blocked.json.errors.some((e) => e.includes('disallowed successor')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('review scope-inventory classifies mapped-current, cross-change-only, and unowned/unmapped', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-rev-scope-'));
  try {
    git(['init', '-b', 'main'], tmp);
    git(['config', 'user.email', 'test@example.com'], tmp);
    git(['config', 'user.name', 'Test'], tmp);
    writeFile(tmp, 'README.md', '# Repo\n');
    git(['add', '.'], tmp);
    git(['commit', '-m', 'base'], tmp);
    const baseSha = git(['rev-parse', 'HEAD'], tmp);

    const chA = path.join(tmp, 'fp-docs', 'changes', 'feat-a');
    const chB = path.join(tmp, 'fp-docs', 'changes', 'feat-b');
    writeFile(chA, 'tasks/plan-backend.md', `# Plan A\n\n- [x] **Task backend-001: A**\n**Depends on:** None\nFiles: \`src/a.py\`\n`);
    writeFile(chB, 'tasks/plan-backend.md', `# Plan B\n\n- [x] **Task backend-001: B**\n**Depends on:** None\nFiles: \`src/b.py\`\n`);
    writeFile(tmp, 'src/a.py', '# a\n');
    writeFile(tmp, 'src/b.py', '# b\n');
    writeFile(tmp, 'src/mystery.py', '# mystery\n');
    git(['add', '.'], tmp);
    git(['commit', '-m', 'changes'], tmp);

    const inv = runFp(['review', 'scope-inventory', '--change', chA, '--root', tmp, '--base', baseSha]);
    assert.equal(inv.code, 0);
    const byObs = Object.fromEntries(inv.json.data.matrix.filter((r) => r.observed !== 'N/A').map((r) => [r.observed, r]));
    assert.equal(byObs['src/a.py'].classification, 'mapped-current');
    assert.equal(byObs['src/b.py'].classification, 'cross-change-only');
    assert.equal(byObs['src/b.py'].owner, 'feat-b');
    assert.equal(byObs['src/mystery.py'].classification, 'unowned/unmapped');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('review progress-state reconciles ledger against owner checkboxes and rejects attempt 4', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-rev-prog-'));
  try {
    writeFile(tmp, 'tasks/plan-backend.md', `# Plan\n\n- [ ] **Task backend-001: A**\n**Depends on:** None\n`);
    writeFile(
      tmp,
      '.fp-execute/progress.md',
      `# fp-execute-sdd progress\n\nExecution strategy: SDD\nSDD continuation mode: step-confirmation\nBase SHA: abc1234\n\n## Completed Evidence\n- backend-001; owner tasks/plan-backend.md\n\n## Final Review Scope\n- reviewAttempt: 4\n- maxReviewAttempts=3\n`,
    );
    const res = runFp(['review', 'progress-state', '--change', tmp]);
    assert.equal(res.code, 2);
    assert.ok(res.json.errors.some((e) => e.includes('attempt 4 is forbidden')));
    assert.equal(res.json.data.mismatches.length, 1);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
