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

test('ledger coverage-parse computes exact unrounded counters for cobertura, lcov, json, and jacoco', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-cov-'));
  try {
    // Cobertura: 799/1000 = 79.9% (below 80% — rounding must NOT falsely pass!)
    writeFile(
      tmp,
      'coverage.xml',
      `<coverage lines-covered="799" lines-valid="1000" branches-covered="50" branches-valid="100"><packages><package><classes><class filename="src/service.py"><lines><line number="10" hits="0"/><line number="11" hits="0"/></lines></class></classes></package></packages></coverage>`,
    );
    const cob = runFp(['ledger', 'coverage-parse', '--format', 'cobertura', '--file', path.join(tmp, 'coverage.xml'), '--target', '80']);
    assert.equal(cob.code, 2);
    assert.equal(cob.json.data.numerator, 799);
    assert.equal(cob.json.data.denominator, 1000);
    assert.equal(cob.json.data.meetsTarget, false);
    assert.equal(cob.json.data.topGaps[0].file, 'src/service.py');

    // LCOV: 9/10 = 90%
    writeFile(tmp, 'lcov.info', 'SF:src/a.ts\nDA:1,1\nDA:2,0\nLH:9\nLF:10\nend_of_record\n');
    const lcov = runFp(['ledger', 'coverage-parse', '--format', 'lcov', '--file', path.join(tmp, 'lcov.info'), '--target', '85']);
    assert.equal(lcov.code, 0);
    assert.equal(lcov.json.data.exactPct, 90);

    // coverage.py JSON
    writeFile(
      tmp,
      'cov.json',
      JSON.stringify({ totals: { covered_lines: 40, num_statements: 50 }, files: { 'app.py': { missing_lines: [1, 2] } } }),
    );
    const cj = runFp(['ledger', 'coverage-parse', '--format', 'json', '--file', path.join(tmp, 'cov.json'), '--target', '80']);
    assert.equal(cj.code, 0);
    assert.equal(cj.json.data.exactPct, 80);

    // JaCoCo
    writeFile(tmp, 'jacoco.xml', '<report><counter type="LINE" missed="2" covered="8"/></report>');
    const jc = runFp(['ledger', 'coverage-parse', '--format', 'jacoco', '--file', path.join(tmp, 'jacoco.xml'), '--target', '80']);
    assert.equal(jc.code, 0);
    assert.equal(jc.json.data.exactPct, 80);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('ledger next-id returns strictly monotonic IDs and module-review-check enforces COMPLETE predicates', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-mr-'));
  try {
    writeFile(tmp, 'review.md', '# Review\n\nCurrent state: COMPLETE\n');
    writeFile(tmp, 'scope.md', '# Scope\n');
    writeFile(tmp, 'baseline.md', '# Baseline\n');
    writeFile(tmp, 'waves.md', '# Waves\n');
    writeFile(tmp, 'summary.md', '# Summary\n');
    writeFile(tmp, '.fp-module-review/progress.md', '# Progress\n');
    writeFile(tmp, 'findings/MR-F001.md', '# MR-F001\n\n- State: fixed\n');
    writeFile(tmp, 'findings/MR-F002.md', '# MR-F002\n\n- State: awaiting-user-confirmation\n');

    const nxt = runFp(['ledger', 'next-id', '--dir', tmp, '--prefix', 'MR-F']);
    assert.equal(nxt.code, 0);
    assert.equal(nxt.json.data.nextId, 'MR-F003');

    // COMPLETE must fail while MR-F002 is awaiting-user-confirmation
    let mr = runFp(['ledger', 'module-review-check', '--workspace', tmp]);
    assert.equal(mr.code, 2);
    assert.equal(mr.json.data.canComplete, false);
    assert.equal(mr.json.data.canCompleteWithAwaiting, false); // errors > 0 because review.md claimed COMPLETE

    // Switching review.md to COMPLETE_WITH_AWAITING passes
    writeFile(tmp, 'review.md', '# Review\n\nCurrent state: COMPLETE_WITH_AWAITING\n');
    mr = runFp(['ledger', 'module-review-check', '--workspace', tmp]);
    assert.equal(mr.code, 0);
    assert.equal(mr.json.data.canCompleteWithAwaiting, true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
