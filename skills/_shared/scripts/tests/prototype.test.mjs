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

function git(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

function writeFile(root, rel, content) {
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
}

test('prototype validate & hash-manifest verify static-modular manifest and detect stale hashes', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-proto-'));
  try {
    writeFile(tmp, 'app/Button.vue', '<template><button>Ok</button></template>');
    const base = 'fp-docs/prototype-bases/admin-web';
    writeFile(tmp, `${base}/css/tokens.css`, ':root { --c: #000; }');
    writeFile(tmp, `${base}/js/guard.js`, 'window.__FP_PROTOTYPE__ = { dataMode: "mock-only" };');
    writeFile(tmp, `${base}/js/components.js`, 'window.C = {};');
    writeFile(tmp, `${base}/examples/index.html`, '<!doctype html><script src="../js/guard.js"></script>');
    const owned = ['css/tokens.css', 'js/guard.js', 'js/components.js', 'examples/index.html'];
    const manifest = {
      schema: 'fp-prototype/v1',
      kind: 'base',
      mode: 'static-modular',
      appId: 'admin-web',
      appRoot: 'app',
      delivery: 'no-build',
      entry: 'examples/index.html',
      commands: { build: null, preview: { relativeTo: 'artifact', cwd: '.', run: 'echo preview' } },
      componentMap: [{ source: 'bk-button', static: '.ao-button' }],
      sources: [{ path: 'app/Button.vue', sha256: sha256File(path.join(tmp, 'app/Button.vue')) }],
      ownedFiles: owned.map((p) => ({ path: p, sha256: sha256File(path.join(tmp, base, p)) })),
      dataMode: 'mock-only',
      networkPolicy: 'deny-business-network',
      scenarios: ['default'],
      verification: { structure: 'not-run', preview: 'not-run', network: 'not-run', visual: 'not-run', evidence: null },
      directOpen: { relativeTo: 'artifact', path: 'examples/index.html', protocol: 'file' },
      scriptOrder: ['js/guard.js', 'js/components.js'],
    };
    writeFile(tmp, `${base}/manifest.json`, JSON.stringify(manifest, null, 2));

    let res = runFp(['prototype', 'validate', '--root', tmp, '--path', `${base}/manifest.json`, '--check-freshness']);
    assert.equal(res.code, 0);

    // Mutate source -> stale detected
    writeFile(tmp, 'app/Button.vue', '<template><button>Updated</button></template>');
    res = runFp(['prototype', 'validate', '--root', tmp, '--path', `${base}/manifest.json`, '--check-freshness']);
    assert.equal(res.code, 2);
    assert.match(res.json.errors[0], /stale source/);

    // hash-manifest --apply updates and passes again
    const hm = runFp(['prototype', 'hash-manifest', '--root', tmp, '--path', `${base}/manifest.json`, '--apply']);
    assert.equal(hm.code, 0);
    assert.equal(hm.json.data.sourceDiffs.length, 1);

    res = runFp(['prototype', 'validate', '--root', tmp, '--path', `${base}/manifest.json`, '--check-freshness']);
    assert.equal(res.code, 0);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('prototype gitignore-guard manages block while preserving existing rules and verifies git check-ignore per path', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-gi-'));
  try {
    git(['init', '-b', 'main'], tmp);
    git(['config', 'user.email', 'test@example.com'], tmp);
    git(['config', 'user.name', 'Test'], tmp);
    writeFile(tmp, 'fp-docs/.gitignore', '# custom user rule\n*.tmp\n');

    // Read-only check reports missing block
    let res = runFp(['prototype', 'gitignore-guard', '--root', tmp]);
    assert.equal(res.code, 2);
    assert.equal(res.json.data.blockState, 'missing-block');

    // Apply managed block
    res = runFp(['prototype', 'gitignore-guard', '--root', tmp, '--apply']);
    assert.equal(res.code, 0);
    assert.equal(res.json.data.applied, true);
    const content = fs.readFileSync(path.join(tmp, 'fp-docs', '.gitignore'), 'utf8');
    assert.ok(content.includes('# custom user rule'));
    assert.ok(content.includes('*.tmp'));
    assert.ok(content.includes('# >>> FeaturePilot local prototypes >>>'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
