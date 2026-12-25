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

test('git commit-preflight detects branch, forbidden staged files, and db-audit-trigger detects Django models/migrations', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-git-'));
  try {
    git(['init', '-b', 'feat/demo'], tmp);
    git(['config', 'user.email', 'test@example.com'], tmp);
    git(['config', 'user.name', 'Test'], tmp);
    writeFile(tmp, 'README.md', '# Demo\n');
    git(['add', '.'], tmp);
    git(['commit', '-m', 'init'], tmp);

    // Stage Django model + migration + normal file
    writeFile(tmp, 'apps/core/models.py', 'class Demo: pass\n');
    writeFile(tmp, 'apps/core/migrations/0002_demo.py', 'operations = []\n');
    writeFile(tmp, 'apps/core/views.py', 'def ok(): return 1\n');
    git(['add', '.'], tmp);

    const dbRes = runFp(['git', 'db-audit-trigger', '--root', tmp]);
    assert.equal(dbRes.code, 0);
    assert.equal(dbRes.json.data.triggered, true);
    assert.equal(dbRes.json.data.modelFiles.length, 1);
    assert.equal(dbRes.json.data.migrationFiles.length, 1);

    const preOk = runFp(['git', 'commit-preflight', '--root', tmp, '--mode', 'local']);
    assert.equal(preOk.code, 0);
    assert.equal(preOk.json.data.branch, 'feat/demo');
    assert.equal(preOk.json.data.staged.length, 3);

    // Staging .env must fail preflight
    writeFile(tmp, '.env', 'SECRET=1\n');
    git(['add', '-f', '.env'], tmp);
    const preBad = runFp(['git', 'commit-preflight', '--root', tmp, '--mode', 'local']);
    assert.equal(preBad.code, 2);
    assert.ok(preBad.json.errors.some((e) => e.includes('.env')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('git merge-preflight, merge-preview (--simulate), and merge-state detect conflicts accurately', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-merge-'));
  try {
    git(['init', '-b', 'main'], tmp);
    git(['config', 'user.email', 'test@example.com'], tmp);
    git(['config', 'user.name', 'Test'], tmp);
    writeFile(tmp, 'a.txt', 'base\n');
    git(['add', '.'], tmp);
    git(['commit', '-m', 'base'], tmp);

    git(['checkout', '-b', 'src'], tmp);
    writeFile(tmp, 'a.txt', 'from-src\n');
    git(['add', '.'], tmp);
    git(['commit', '-m', 'src change'], tmp);

    git(['checkout', 'main'], tmp);
    writeFile(tmp, 'a.txt', 'from-main\n');
    git(['add', '.'], tmp);
    git(['commit', '-m', 'main change'], tmp);

    const pre = runFp(['git', 'merge-preflight', '--root', tmp, '--source', 'src', '--target', 'main']);
    assert.equal(pre.code, 0);

    const prev = runFp(['git', 'merge-preview', '--root', tmp, '--source', 'src', '--target', 'main', '--simulate']);
    assert.equal(prev.code, 0);
    assert.equal(prev.json.data.relation, 'diverged-merge-commit');
    assert.equal(prev.json.data.simulation.clean, false);
    assert.deepEqual(prev.json.data.simulation.conflictFiles, ['a.txt']);

    // Verify original repo stayed clean (zero-write)
    assert.equal(git(['status', '--short'], tmp), '');

    // Trigger real conflict and test merge-state
    try {
      git(['merge', '--no-edit', 'src'], tmp);
    } catch {
      // expected conflict
    }
    const ms = runFp(['git', 'merge-state', '--root', tmp]);
    assert.equal(ms.code, 2);
    assert.equal(ms.json.status, 'conflicts');
    assert.deepEqual(ms.json.data.unmergedPaths, ['a.txt']);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
