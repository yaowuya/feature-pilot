import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { sha256File } from '../lib/common.mjs';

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

test('ui-verify hash-inputs produces stable fingerprint regardless of input order', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-ui-'));
  try {
    writeFile(tmp, 'src/a.vue', '<template>A</template>');
    writeFile(tmp, 'src/b.css', '.a { color: red; }');
    const r1 = runFp(['ui-verify', 'hash-inputs', '--root', tmp, '--files', 'src/b.css,src/a.vue']);
    const r2 = runFp(['ui-verify', 'hash-inputs', '--root', tmp, '--files', 'src/a.vue,src/b.css']);
    assert.equal(r1.code, 0);
    assert.equal(r1.json.data.inputFingerprint, r2.json.data.inputFingerprint);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('ui-verify scan-mocks flags page.route / msw and passes real browser tests', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-mock-'));
  try {
    writeFile(tmp, 'e2e/real.spec.ts', 'test("login", async ({ page }) => { await page.goto("/login"); });\n');
    let res = runFp(['ui-verify', 'scan-mocks', '--root', tmp, '--paths', 'e2e/real.spec.ts']);
    assert.equal(res.code, 0);

    writeFile(
      tmp,
      'e2e/mocked.spec.ts',
      'import { setupWorker } from "msw";\ntest("bad", async ({ page }) => { await page.route("**/api/**", r => r.fulfill({ status: 200 })); });\n',
    );
    res = runFp(['ui-verify', 'scan-mocks', '--root', tmp, '--paths', 'e2e/mocked.spec.ts']);
    assert.equal(res.code, 2);
    assert.ok(res.json.data.violations.length >= 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('ui-verify check-evidence and check-reuse verify visual/E2E evidence channels', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-ev-'));
  try {
    writeFile(tmp, '.fp-execute/visual/frontend-001/case-1/manifest.md', '# Visual Manifest\n');
    writeFile(tmp, '.fp-execute/visual/frontend-001/case-1/reference.png', 'ref-bytes');
    writeFile(tmp, '.fp-execute/visual/frontend-001/case-1/current.png', 'cur-bytes');
    writeFile(
      tmp,
      '.fp-execute/e2e/frontend-001/case-1/coverage-matrix.md',
      '| Condition | Status |\n| --- | --- |\n| Happy path | covered |\n',
    );
    writeFile(
      tmp,
      '.fp-execute/e2e/frontend-001/case-1/e2e-result.md',
      [
        '- Executed command: playwright test',
        '- Environment identity: local',
        '- Destination: http://localhost:5173',
        '- Start: 2026-12-24T10:00:00Z',
        '- End: 2026-12-24T10:01:00Z',
        '- Attempts: 1',
        '- Test IDs: e2e-1',
        '- Artifacts: trace.zip',
        '- Coverage matrix reference: .fp-execute/e2e/frontend-001/case-1/coverage-matrix.md',
        '- Cleanup: deleted created record',
        '- Mocked Core API: false',
      ].join('\n'),
    );

    const ev = runFp(['ui-verify', 'check-evidence', '--change', tmp]);
    assert.equal(ev.code, 0);
    assert.equal(ev.json.data.visualCases.length, 1);
    assert.equal(ev.json.data.e2eCases.length, 1);

    const curHash = sha256File(path.join(tmp, '.fp-execute/visual/frontend-001/case-1/current.png'));
    writeFile(
      tmp,
      '.fp-execute/reviews/frontend-001-case-1-visual-review-1.md',
      `Verdict: VISUAL_REVIEW_PASS\nInput fingerprint: ${'a'.repeat(64)}\ncurrent.png: ${curHash}\n`,
    );
    const reuseOk = runFp([
      'ui-verify', 'check-reuse',
      '--root', tmp,
      '--manifest', path.join(tmp, '.fp-execute/visual/frontend-001/case-1/manifest.md'),
      '--review', path.join(tmp, '.fp-execute/reviews/frontend-001-case-1-visual-review-1.md'),
    ]);
    assert.equal(reuseOk.code, 0);
    assert.equal(reuseOk.json.data.runtime_check_required, true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
