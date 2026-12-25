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

function writeFile(root, rel, content) {
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
}

const VALID_PROPOSAL_WITH_LEDGER = `# Proposal

## Why
Why text.

## What Changes
### 1. First change
Details.

## Capabilities
### New Capabilities
- Cap A
### Modified Capabilities
- None

## Out of Scope
- None

## Impact
Impacted modules.

### Handoff Decision Ledger

| ID | Decision | Source | Blocking | Status | Evidence / explicit confirmation |
| --- | --- | --- | --- | --- | --- |
| P-001 | Use small form | user message #2 | yes | \`user-confirmed\` | P-001 selected small form in user reply |
| P-002 | Reuse auth module | \`src/auth.py:12\` | no | \`code-verified\` | P-002 verified in src/auth.py:12 |

### Pre-write Confirmation Evidence

- Covered IDs: \`P-001\`, \`P-002\`
- Outstanding blocking decisions: \`none\`
- Explicit user authorization to write: User replied "确认按 P-001 写入 proposal.md"
`;

test('gate check-ledger passes valid proposal and rejects non-terminal / placeholder / mismatched Covered IDs', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-gate-'));
  try {
    const okDir = path.join(tmp, 'ok');
    writeFile(okDir, 'proposal.md', VALID_PROPOSAL_WITH_LEDGER);
    let res = runFp(['gate', 'check-ledger', '--change', okDir, '--stage', 'proposal']);
    assert.equal(res.code, 0);
    assert.equal(res.json.ok, true);
    assert.equal(res.json.data.stats.total, 2);
    assert.equal(res.json.data.stats.blocking, 1);

    // Reject needs-user-confirmation + placeholder auth
    const badDir = path.join(tmp, 'bad');
    writeFile(
      badDir,
      'proposal.md',
      VALID_PROPOSAL_WITH_LEDGER.replace('`user-confirmed`', '`needs-user-confirmation`')
        .replace('`P-001`, `P-002`', '`P-001`')
        .replace('User replied "确认按 P-001 写入 proposal.md"', '<本次确认消息或等价明确授权>'),
    );
    res = runFp(['gate', 'check-ledger', '--change', badDir, '--stage', 'proposal']);
    assert.equal(res.code, 2);
    assert.equal(res.json.ok, false);
    assert.ok(res.json.errors.some((e) => e.includes('needs-user-confirmation')));
    assert.ok(res.json.errors.some((e) => e.includes('Covered IDs missing')));
    assert.ok(res.json.errors.some((e) => e.includes('Explicit user authorization')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('gate check-ledger detects cross-end duplicate D-NNN in design', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-gate-design-'));
  try {
    writeFile(
      tmp,
      'design/00-index.md',
      `# Design Index\n\n## Canonical End Entrypoints\n\n| End | Canonical entrypoint | Mode |\n| --- | --- | --- |\n| Backend | \`design/backend.md\` | small |\n| Frontend | \`design/frontend.md\` | small |\n`,
    );
    const makeDesign = (id) => `# Design\n\n### 设计范围适用性\n\n| 范围 | 是否适用 | Owner |\n| --- | --- | --- |\n| 架构主线 | 适用 | 本文件 |\n| 核心对象与职责 | 适用 | 本文件 |\n| 风险 | 适用 | 本文件 |\n| 验证方案 | 适用 | 本文件 |\n\n### Decision Ledger\n\n| ID | Decision | Source | Blocking | Status | Evidence / explicit confirmation |\n| --- | --- | --- | --- | --- | --- |\n| ${id} | Choice | user msg | yes | \`user-confirmed\` | ${id} confirmed option A in reply |\n\n### Pre-write Confirmation Evidence\n\n- Covered IDs: \`${id}\`\n- Outstanding blocking decisions: \`none\`\n- Explicit user authorization to write: Confirmed write in turn 4\n- Confirmed review revisions merged: none\n`;

    writeFile(tmp, 'design/backend.md', makeDesign('D-001'));
    writeFile(tmp, 'design/frontend.md', makeDesign('D-001'));
    const dup = runFp(['gate', 'check-ledger', '--change', tmp, '--stage', 'design']);
    assert.equal(dup.code, 2);
    assert.ok(dup.json.errors.some((e) => e.includes("Cross-end duplicate design decision ID 'D-001'")));

    writeFile(tmp, 'design/frontend.md', makeDesign('D-002'));
    const ok = runFp(['gate', 'check-ledger', '--change', tmp, '--stage', 'design']);
    assert.equal(ok.code, 0);
    assert.equal(ok.json.data.stats.total, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('gate check-archive blocks on UI/E2E FAIL and passes on valid final review', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-gate-arch-'));
  try {
    const ch = path.join(tmp, 'fp-docs', 'changes', 'demo');
    writeFile(ch, 'proposal.md', VALID_PROPOSAL_WITH_LEDGER);
    writeFile(ch, 'tasks/plan-backend.md', `# Plan\n\n- [x] **Task backend-001: Done**\n**Depends on:** None\n`);
    writeFile(
      ch,
      '.fp-execute/reviews/20261224-1200-final-review.md',
      `# Final Review\n\n- Final Verdict: FAIL\n- UI/E2E Gate: FAIL\n`,
    );

    let res = runFp(['gate', 'check-archive', '--change', ch, '--root', tmp, '--date', '2026-12-24']);
    assert.equal(res.code, 2);
    assert.equal(res.json.data.canArchive, false);
    assert.ok(res.json.data.nonWaivableBlockers.some((b) => b.includes('UI/E2E Gate is FAIL')));

    writeFile(
      ch,
      '.fp-execute/reviews/20261224-1300-final-review.md',
      `# Final Review\n\n- Final Verdict: PASS\n- UI/E2E Gate: N/A\n`,
    );
    res = runFp(['gate', 'check-archive', '--change', ch, '--root', tmp, '--date', '2026-12-24']);
    assert.equal(res.code, 0);
    assert.equal(res.json.data.canArchive, true);
    assert.equal(res.json.data.archiveTarget, 'fp-docs/archive/2026-12-24-demo/');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
