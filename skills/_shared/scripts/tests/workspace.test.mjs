import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { sha256File, sha256Text } from '../lib/common.mjs';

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

test('workspace probe detects external docs, stack signals, and active changes', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-ws-'));
  try {
    writeFile(tmp, 'CLAUDE.md', '# Claude rules\n');
    writeFile(tmp, 'apps/web/package.json', JSON.stringify({ dependencies: { vue: '^3.5.0' }, devDependencies: { vite: '^5.0.0' } }));
    writeFile(tmp, 'manage.py', '# django\n');
    writeFile(tmp, 'fp-docs/manifest.md', '# Manifest\n');
    writeFile(tmp, 'fp-docs/changes/demo/proposal.md', '# Proposal\n');

    const res = runFp(['workspace', 'probe', '--root', tmp]);
    assert.equal(res.code, 0);
    assert.equal(res.json.data.manifestExists, true);
    assert.equal(res.json.data.externalDocs[0].rel, 'CLAUDE.md');
    assert.equal(res.json.data.stack.frontendApps.length, 1);
    assert.equal(res.json.data.stack.frontendApps[0].appRoot, 'apps/web');
    assert.equal(res.json.data.stack.backendApps[0].djangoCandidate, true);
    assert.equal(res.json.data.activeChanges[0].slug, 'demo');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('workspace freshness-check computes live fresh, stale, and user-edit-conflict without storing verdicts', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-fresh-'));
  try {
    writeFile(tmp, 'pyproject.toml', 'name = "demo"\n');
    const secBody = '- pytest (pyproject.toml)';
    writeFile(tmp, 'fp-docs/intel/project-facts.md', `# Project Facts\n\n## Validation and Quality Gates\n\n${secBody}\n`);
    writeFile(
      tmp,
      'fp-docs/intel/.freshness.json',
      JSON.stringify({
        schema: 'fp-project-facts-freshness/v1',
        generatorVersion: '1.0.0',
        generatedTime: '2026-12-24T00:00:00Z',
        sections: [
          {
            artifactSectionId: 'Validation and Quality Gates',
            bodyHash: sha256Text(secBody),
            sources: [{ relativePath: 'pyproject.toml', fingerprint: sha256File(path.join(tmp, 'pyproject.toml')) }],
          },
        ],
      }),
    );

    // 1. Fresh
    let res = runFp(['workspace', 'freshness-check', '--root', tmp]);
    assert.equal(res.code, 0);
    assert.equal(res.json.data.sections[0].liveStatus, 'fresh');

    // 2. Source changed -> stale
    writeFile(tmp, 'pyproject.toml', 'name = "demo-v2"\n');
    res = runFp(['workspace', 'freshness-check', '--root', tmp]);
    assert.equal(res.json.data.sections[0].liveStatus, 'stale');

    // 3. Body edited -> user-edit-conflict
    writeFile(tmp, 'fp-docs/intel/project-facts.md', '# Project Facts\n\n## Validation and Quality Gates\n\n- manual user edit\n');
    res = runFp(['workspace', 'freshness-check', '--root', tmp]);
    assert.equal(res.json.data.sections[0].liveStatus, 'user-edit-conflict');

    // 4. freshness-update --apply syncs hashes and returns to fresh
    const upd = runFp(['workspace', 'freshness-update', '--root', tmp, '--apply']);
    assert.equal(upd.code, 0);
    assert.equal(upd.json.data.applied, true);
    res = runFp(['workspace', 'freshness-check', '--root', tmp]);
    assert.equal(res.json.data.sections[0].liveStatus, 'fresh');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
