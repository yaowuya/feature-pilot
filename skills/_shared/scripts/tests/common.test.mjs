import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  parseArgs,
  resolveSafeRelativePath,
  splitLines,
  sha256Text,
  sanitizeUrl,
  toPosixRelative,
} from '../lib/common.mjs';

const FP_MJS = path.resolve(import.meta.dirname, '..', 'fp.mjs');

test('parseArgs handles flags, equals, booleans, and repeatables', () => {
  const res = parseArgs(['artifact', 'resolve', '--change', 'foo', '--apply', '--item=a', '--item', 'b']);
  assert.deepEqual(res.positionals, ['artifact', 'resolve']);
  assert.equal(res.flags.change, 'foo');
  assert.equal(res.flags.apply, true);
  assert.deepEqual(res.flags.item, ['a', 'b']);
});

test('splitLines matches .NET ReadAllLines line counting', () => {
  assert.deepEqual(splitLines(''), []);
  assert.deepEqual(splitLines('a\nb\n'), ['a', 'b']);
  assert.deepEqual(splitLines('a\r\nb\r\n'), ['a', 'b']);
  assert.deepEqual(splitLines('a\nb'), ['a', 'b']);
  assert.deepEqual(splitLines('\n'), ['']);
});

test('resolveSafeRelativePath blocks traversal, absolute paths, and protected dirs', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-common-'));
  try {
    assert.equal(resolveSafeRelativePath(tmp, '.', { allowRoot: true }), path.resolve(tmp));
    assert.throws(() => resolveSafeRelativePath(tmp, '../escape'), /unsafe path/);
    assert.throws(() => resolveSafeRelativePath(tmp, '/etc/passwd'), /unsafe path/);
    assert.throws(() => resolveSafeRelativePath(tmp, 'C:/Windows'), /unsafe path/);
    assert.throws(() => resolveSafeRelativePath(tmp, '.env.local'), /protected data/);
    assert.throws(() => resolveSafeRelativePath(tmp, 'sub/.git/config'), /protected data/);
    const ok = resolveSafeRelativePath(tmp, 'src/app.js');
    assert.equal(toPosixRelative(tmp, ok), 'src/app.js');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('sanitizeUrl strips embedded credentials', () => {
  assert.equal(
    sanitizeUrl('https://user:secret_token@gitlab.example.com/group/repo.git'),
    'https://***@gitlab.example.com/group/repo.git',
  );
  assert.equal(sanitizeUrl('git@github.com:org/repo.git'), 'git@github.com:org/repo.git');
});

test('sha256Text returns lowercase 64-char hex', () => {
  const digest = sha256Text('hello');
  assert.equal(digest, '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824');
});

test('fp.mjs --version and --help return valid JSON with exit 0', () => {
  const out = execFileSync(process.execPath, [FP_MJS, '--version'], { encoding: 'utf8' });
  const parsed = JSON.parse(out);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.data.version, '1.0.0');

  const helpOut = execFileSync(process.execPath, [FP_MJS, '--help'], { encoding: 'utf8' });
  const helpParsed = JSON.parse(helpOut);
  assert.equal(helpParsed.ok, true);
  assert.ok(Array.isArray(helpParsed.data.domains.artifact));
});
