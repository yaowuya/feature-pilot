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
  isSymlinkOrReparse,
  makeResult,
  normalizePath,
  readText,
  resolveSafeRelativePath,
  sha256File,
  toPosixPath,
  writeTextUtf8,
} from './common.mjs';

const BLOCK_START = '# >>> FeaturePilot local prototypes >>>';
const BLOCK_END = '# <<< FeaturePilot local prototypes <<<';
const TEMPLATE_GITIGNORE_PATH = path.resolve(import.meta.dirname, '..', '..', 'prototype.gitignore');

function failProto(msg) {
  throw new ValidationError(`Prototype validation failed: ${msg}`);
}

function requireCond(cond, msg) {
  if (!cond) failProto(msg);
}

function getValue(obj, name) {
  requireCond(obj !== null && obj !== undefined && typeof obj === 'object', `missing object for ${name}`);
  requireCond(Object.prototype.hasOwnProperty.call(obj, name), `missing property ${name}`);
  return obj[name];
}

function getOptional(obj, name) {
  if (obj === null || obj === undefined || typeof obj !== 'object') return { present: false, value: null };
  if (!Object.prototype.hasOwnProperty.call(obj, name)) return { present: false, value: null };
  return { present: true, value: obj[name] };
}

function requireText(val, name) {
  requireCond(typeof val === 'string' && val.trim().length > 0, `invalid ${name}`);
  return val;
}

function safeProtoPath(root, rel, allowRoot = false) {
  try {
    return resolveSafeRelativePath(root, rel, { allowRoot, blockProtected: true, label: 'path' });
  } catch (err) {
    failProto(err.message);
  }
}

function requireFilePath(root, rel) {
  const full = safeProtoPath(root, rel, false);
  requireCond(isFile(full), `missing file: ${rel}`);
  return full;
}

function requireDigest(val) {
  requireCond(typeof val === 'string' && /^[a-fA-F0-9]{64}$/.test(val), 'invalid sha256');
  return val.toLowerCase();
}

function matchHash(filePath, expected, msg) {
  requireCond(isFile(filePath), `${msg} (missing file)`);
  requireCond(sha256File(filePath) === expected, msg);
}

function assertCommand(project, artifact, cmd, checkFreshness) {
  const relativeTo = requireText(getValue(cmd, 'relativeTo'), 'command relativeTo');
  requireCond(relativeTo === 'project' || relativeTo === 'artifact', 'invalid command relativeTo');
  const cmdRoot = relativeTo === 'project' ? project : artifact;
  const cwd = safeProtoPath(cmdRoot, getValue(cmd, 'cwd'), true);
  requireText(getValue(cmd, 'run'), 'command run');
  if (checkFreshness) {
    requireCond(isDir(cwd), 'missing command cwd');
  }
}

function assertClassicScript(filePath, label) {
  const txt = readText(filePath);
  requireCond(!/^\s*(?:import|export)\b/m.test(txt), `module syntax breaks direct file open: ${label}`);
}

/**
 * Full structural & optional freshness validation with 100% parity to scripts/validate-prototype.ps1.
 */
export function validatePrototype(projectRoot, prototypePath, { checkFreshness = false } = {}) {
  requireCond(isDir(projectRoot), 'missing project root');
  const project = normalizePath(projectRoot);
  const fullPath = requireFilePath(project, prototypePath);

  if (/^fp-docs\/(?:changes|archive)\/[^/]+\/prototype\.html$/.test(prototypePath)) {
    const siblingDir = path.join(path.dirname(fullPath), 'prototype');
    requireCond(!fs.existsSync(siblingDir), 'prototype-conflict: legacy HTML and native directory coexist');
    return {
      mode: 'standalone-html',
      kind: 'change',
      message: 'Legacy prototype structure valid; runtime and fidelity not verified.',
    };
  }

  const baseMatch = /^fp-docs\/prototype-bases\/([a-z0-9]+(?:-[a-z0-9]+)*)\/manifest\.json$/.exec(prototypePath);
  const isBase = Boolean(baseMatch);
  const baseId = baseMatch ? baseMatch[1] : '';
  const isChange = /^fp-docs\/(?:changes|archive)\/[^/]+\/prototype\/manifest\.json$/.test(prototypePath);
  requireCond(isBase || isChange, 'non-canonical prototype path');

  const artifact = normalizePath(path.dirname(fullPath));
  if (isChange) {
    const legacyHtml = path.join(path.dirname(artifact), 'prototype.html');
    requireCond(!fs.existsSync(legacyHtml), 'prototype-conflict: native directory and legacy HTML coexist');
  }

  let m;
  try {
    m = JSON.parse(readText(fullPath));
  } catch (err) {
    failProto(`invalid JSON: ${err.message}`);
  }

  requireCond(requireText(getValue(m, 'schema'), 'schema') === 'fp-prototype/v1', 'unsupported schema');
  const mode = requireText(getValue(m, 'mode'), 'mode');
  requireCond(mode === 'project-native' || mode === 'static-modular', 'invalid mode');
  const isStatic = mode === 'static-modular';
  const kind = requireText(getValue(m, 'kind'), 'kind');
  requireCond((isBase && kind === 'base') || (isChange && kind === 'change'), 'kind does not match path');
  const appId = requireText(getValue(m, 'appId'), 'appId');
  requireCond(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(appId), 'invalid appId');
  if (isBase) requireCond(appId === baseId, 'appId does not match base path');
  const appRoot = safeProtoPath(project, getValue(m, 'appRoot'), true);

  if (!isStatic) {
    const fw = getValue(m, 'framework');
    requireText(getValue(fw, 'name'), 'framework name');
    requireText(getValue(fw, 'version'), 'framework version');
  }
  requireCond(requireText(getValue(m, 'dataMode'), 'dataMode') === 'mock-only', 'dataMode must be mock-only');
  requireCond(
    requireText(getValue(m, 'networkPolicy'), 'networkPolicy') === 'deny-business-network',
    'invalid networkPolicy',
  );

  const entryPaths = [];
  const orderedScriptPaths = [];

  if (!isStatic) {
    const srcE = requireText(getValue(m, 'sourceEntry'), 'sourceEntry');
    const mockE = requireText(getValue(m, 'mockEntry'), 'mockEntry');
    const prevE = requireText(getValue(m, 'previewEntry'), 'previewEntry');
    requireCond(prevE === 'preview/index.html', 'previewEntry must be preview/index.html');
    entryPaths.push(srcE, mockE, prevE);
    for (const e of entryPaths) requireFilePath(artifact, e);
  } else {
    requireCond(requireText(getValue(m, 'delivery'), 'delivery') === 'no-build', 'delivery must be no-build');
    entryPaths.push(requireText(getValue(m, 'entry'), 'entry'));
    for (const opt of ['sourceEntry', 'mockEntry', 'previewEntry']) {
      const prop = getOptional(m, opt);
      if (prop.present && prop.value !== null) {
        entryPaths.push(requireText(prop.value, opt));
      }
    }
    if (isChange) {
      for (const req of ['sourceEntry', 'mockEntry']) {
        const prop = getOptional(m, req);
        requireCond(prop.present && prop.value !== null, `missing property ${req}`);
      }
    }
    for (const e of entryPaths) requireFilePath(artifact, e);

    const compProp = getOptional(m, 'componentMap');
    if (isBase) requireCond(compProp.present, 'missing property componentMap');
    if (compProp.present) {
      requireCond(Array.isArray(compProp.value) && compProp.value.length > 0, 'componentMap required');
      for (const row of compProp.value) {
        requireText(getValue(row, 'source'), 'componentMap source');
        requireText(getValue(row, 'static'), 'componentMap static');
      }
    }

    const scriptOrder = getValue(m, 'scriptOrder');
    requireCond(Array.isArray(scriptOrder) && scriptOrder.length > 0, 'scriptOrder required');
    const seenScripts = new Set();
    for (const s of scriptOrder) {
      const rel = requireText(s, 'scriptOrder entry');
      requireCond(!seenScripts.has(rel), 'duplicate scriptOrder entry');
      seenScripts.add(rel);
      orderedScriptPaths.push(requireFilePath(artifact, rel));
      entryPaths.push(rel);
    }

    const directOpen = getValue(m, 'directOpen');
    requireCond(
      requireText(getValue(directOpen, 'relativeTo'), 'directOpen relativeTo') === 'artifact',
      'invalid directOpen relativeTo',
    );
    requireCond(
      requireText(getValue(directOpen, 'protocol'), 'directOpen protocol') === 'file',
      'invalid directOpen protocol',
    );
    const directRel = requireText(getValue(directOpen, 'path'), 'directOpen path');
    const directPath = requireFilePath(artifact, directRel);
    entryPaths.push(directRel);
    const normalizedEntryHtml = readText(directPath).replace(/'/g, '"');
    requireCond(!/type\s*=\s*"module"/i.test(normalizedEntryHtml), 'module script breaks direct file open: entry');
    for (const sp of orderedScriptPaths) assertClassicScript(sp, sp);
    requireCond(
      readText(orderedScriptPaths[0]).includes('__FP_PROTOTYPE__'),
      'network guard must be the first scriptOrder entry',
    );
  }

  const commands = getValue(m, 'commands');
  assertCommand(project, artifact, getValue(commands, 'preview'), checkFreshness);
  if (isStatic) {
    requireCond(getValue(commands, 'build') === null, 'build command must be null for a no-build prototype');
  } else {
    assertCommand(project, artifact, getValue(commands, 'build'), checkFreshness);
  }

  const sourceRows = getValue(m, 'sources');
  requireCond(Array.isArray(sourceRows) && sourceRows.length > 0, 'sources required');
  const sourcePaths = new Map();
  for (const s of sourceRows) {
    const sp = requireText(getValue(s, 'path'), 'source path');
    requireCond(!sourcePaths.has(sp), 'duplicate source path');
    sourcePaths.set(sp, safeProtoPath(project, sp, false));
    requireDigest(getValue(s, 'sha256'));
  }

  const owned = getValue(m, 'ownedFiles');
  requireCond(Array.isArray(owned), 'invalid ownedFiles');
  const ownedPaths = new Map();
  for (const f of owned) {
    const rel = requireText(getValue(f, 'path'), 'owned file path');
    requireCond(rel !== 'manifest.json' && !ownedPaths.has(rel), 'invalid ownedFiles: self or duplicate');
    ownedPaths.set(rel, requireFilePath(artifact, rel));
    requireDigest(getValue(f, 'sha256'));
  }
  for (const e of entryPaths) {
    requireCond(ownedPaths.has(e), `ownedFiles missing entry: ${e}`);
  }

  // Scan artifact directory for reparse points and unindexed owned files
  const stack = [artifact];
  while (stack.length > 0) {
    const dir = stack.pop();
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const itemFull = path.join(dir, entry.name);
      requireCond(!isSymlinkOrReparse(itemFull), 'unsafe path: reparse-point in artifact');
      if (entry.isDirectory()) {
        if (!['node_modules', '.cache', '.vite'].includes(entry.name)) {
          stack.push(itemFull);
        }
      } else if (normalizePath(itemFull) !== fullPath) {
        const rel = toPosixPath(itemFull.slice(artifact.length + 1));
        requireCond(ownedPaths.has(rel), `unindexed owned file: ${rel}`);
      }
    }
  }

  const scenarios = getValue(m, 'scenarios');
  requireCond(Array.isArray(scenarios) && scenarios.length > 0, 'scenarios required');
  const seenScenarios = new Set();
  for (const sc of scenarios) {
    const id = requireText(sc, 'scenario');
    requireCond(!seenScenarios.has(id), 'duplicate scenario');
    seenScenarios.add(id);
  }

  const verification = getValue(m, 'verification');
  let needsEvidence = false;
  const vNames = isStatic ? ['structure', 'preview', 'network', 'visual'] : ['build', 'preview', 'network', 'visual'];
  for (const name of vNames) {
    const res = requireText(getValue(verification, name), `verification ${name}`);
    requireCond(['not-run', 'passed', 'blocked'].includes(res), `invalid verification ${name}`);
    if (res !== 'not-run') needsEvidence = true;
  }
  if (isStatic) {
    const df = getOptional(verification, 'directFile');
    if (df.present && df.value !== null) {
      const res = requireText(df.value, 'verification directFile');
      requireCond(['not-run', 'passed', 'blocked'].includes(res), 'invalid verification directFile');
      if (res !== 'not-run') needsEvidence = true;
    }
  }
  const evidence = getValue(verification, 'evidence');
  if (needsEvidence || evidence !== null) {
    requireCond(typeof evidence === 'string' && evidence.trim().length > 0, 'verification evidence required');
    requireFilePath(artifact, evidence);
    requireCond(ownedPaths.has(evidence), 'ownedFiles missing evidence');
  }

  const baseProp = getOptional(m, 'baseReference');
  const base = baseProp.present ? baseProp.value : null;
  if (isBase) {
    requireCond(base === null, 'baseReference must be null for base');
  } else {
    requireCond(base !== null && typeof base === 'object', 'missing property baseReference');
    const basePath = getValue(base, 'path');
    requireCond(basePath === `fp-docs/prototype-bases/${appId}/manifest.json`, 'invalid baseReference path');
    const baseFull = safeProtoPath(project, basePath, false);
    const baseHash = requireDigest(getValue(base, 'sha256'));
    if (checkFreshness) matchHash(baseFull, baseHash, 'base revision changed');
  }

  if (checkFreshness) {
    requireCond(isDir(appRoot), 'missing appRoot');
    for (const s of sourceRows) {
      matchHash(sourcePaths.get(s.path), requireDigest(s.sha256), `stale source: ${s.path}`);
    }
    for (const f of owned) {
      matchHash(ownedPaths.get(f.path), requireDigest(f.sha256), `owned file changed: ${f.path}`);
    }
  }

  return {
    mode,
    kind,
    appId,
    message: isStatic
      ? 'Static-modular prototype structure valid; commands not executed; direct file open, network isolation and fidelity require separate evidence.'
      : 'Native prototype structure valid; commands not executed; build, network isolation and fidelity require separate evidence.',
  };
}

function handleValidate({ flags }) {
  const root = getStringFlag(flags, 'root', { required: true });
  const protoPath = getStringFlag(flags, 'path', { required: true });
  const checkFreshness = getBoolFlag(flags, 'check-freshness', false);
  const res = validatePrototype(root, protoPath, { checkFreshness });
  return makeResult({
    ok: true,
    status: 'pass',
    summary: res.message,
    data: { ...res, prototypePath: protoPath, checkFreshness },
  });
}

function handleHashManifest({ flags }) {
  const root = normalizePath(getStringFlag(flags, 'root', { required: true }));
  const protoPath = getStringFlag(flags, 'path', { required: true });
  const apply = getBoolFlag(flags, 'apply', false);
  const fullPath = requireFilePath(root, protoPath);
  const artifact = normalizePath(path.dirname(fullPath));
  const m = JSON.parse(readText(fullPath));

  const sourceDiffs = [];
  for (const s of m.sources || []) {
    const p = safeProtoPath(root, s.path, false);
    const actual = isFile(p) ? sha256File(p) : 'missing';
    if (actual !== String(s.sha256 || '').toLowerCase()) {
      sourceDiffs.push({ path: s.path, recorded: s.sha256, actual });
      if (apply && actual !== 'missing') s.sha256 = actual;
    }
  }

  const ownedDiffs = [];
  for (const f of m.ownedFiles || []) {
    const p = safeProtoPath(artifact, f.path, false);
    const actual = isFile(p) ? sha256File(p) : 'missing';
    if (actual !== String(f.sha256 || '').toLowerCase()) {
      ownedDiffs.push({ path: f.path, recorded: f.sha256, actual });
      if (apply && actual !== 'missing') f.sha256 = actual;
    }
  }

  let baseRefDiff = null;
  if (m.baseReference && m.baseReference.path) {
    const bp = safeProtoPath(root, m.baseReference.path, false);
    const actual = isFile(bp) ? sha256File(bp) : 'missing';
    if (actual !== String(m.baseReference.sha256 || '').toLowerCase()) {
      baseRefDiff = { path: m.baseReference.path, recorded: m.baseReference.sha256, actual };
      if (apply && actual !== 'missing') m.baseReference.sha256 = actual;
    }
  }

  const totalDiffs = sourceDiffs.length + ownedDiffs.length + (baseRefDiff ? 1 : 0);
  if (apply && totalDiffs > 0) {
    writeTextUtf8(fullPath, `${JSON.stringify(m, null, 2)}\n`);
  }

  return makeResult({
    ok: true,
    status: apply ? (totalDiffs > 0 ? 'updated' : 'unchanged') : totalDiffs > 0 ? 'drift' : 'fresh',
    summary:
      totalDiffs === 0
        ? 'All prototype manifest hashes match current disk bytes.'
        : apply
          ? `Updated ${totalDiffs} hash(es) in ${protoPath}.`
          : `Detected ${sourceDiffs.length} source diff(s), ${ownedDiffs.length} ownedFile diff(s), baseRefDiff=${Boolean(baseRefDiff)}.`,
    data: { applied: apply && totalDiffs > 0, sourceDiffs, ownedDiffs, baseRefDiff },
  });
}

function handleGitignoreGuard({ flags }) {
  const rootArg = getStringFlag(flags, 'root');
  const projectRoot = rootArg ? normalizePath(rootArg) : findGitRoot(process.cwd()) || normalizePath(process.cwd());
  const apply = getBoolFlag(flags, 'apply', false);
  const checkPaths = getListFlag(flags, 'paths');

  const templateBlock = readText(TEMPLATE_GITIGNORE_PATH).replace(/\r\n/g, '\n').trim();
  const gitignorePath = path.join(projectRoot, 'fp-docs', '.gitignore');
  const errors = [];
  const warnings = [];

  let blockState = 'missing-file';
  let existingText = '';
  let nextText = `${templateBlock}\n`;

  if (isFile(gitignorePath)) {
    existingText = readText(gitignorePath).replace(/\r\n/g, '\n');
    const starts = [...existingText.matchAll(new RegExp(`^${BLOCK_START.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'gm'))];
    const ends = [...existingText.matchAll(new RegExp(`^${BLOCK_END.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'gm'))];

    if (starts.length === 0 && ends.length === 0) {
      blockState = 'missing-block';
      const prefix = existingText.length === 0 ? '' : existingText.endsWith('\n') ? `${existingText}\n` : `${existingText}\n\n`;
      nextText = `${prefix}${templateBlock}\n`;
    } else if (starts.length === 1 && ends.length === 1 && starts[0].index < ends[0].index) {
      blockState = 'valid-single-block';
      const before = existingText.slice(0, starts[0].index);
      const after = existingText.slice(ends[0].index + BLOCK_END.length);
      nextText = `${before}${templateBlock}${after}`;
      if (!nextText.endsWith('\n')) nextText += '\n';
    } else {
      blockState = 'corrupt-or-duplicate-markers';
      errors.push(`fp-docs/.gitignore has malformed or duplicate managed block markers (starts=${starts.length}, ends=${ends.length})`);
    }
  }

  let applied = false;
  if (apply && errors.length === 0 && existingText !== nextText) {
    writeTextUtf8(gitignorePath, nextText);
    applied = true;
    blockState = 'valid-single-block';
  }

  const isGitRepo = Boolean(findGitRoot(projectRoot));
  const targetsToVerify =
    checkPaths.length > 0
      ? checkPaths
      : [
          'fp-docs/prototype-bases/demo/manifest.json',
          'fp-docs/changes/demo/prototype/manifest.json',
          'fp-docs/changes/demo/prototype.html',
          'fp-docs/archive/2026-01-01-demo/prototype/manifest.json',
          'fp-docs/archive/2026-01-01-demo/prototype.html',
        ];

  const ignoreChecks = [];
  const trackedPrototypes = [];

  if (isGitRepo) {
    // Check each path individually so exit 0 on one ignored path never hides an unignored path
    for (const p of targetsToVerify) {
      const ci = execSafe('git', ['check-ignore', '--no-index', '-v', '--', p], {
        cwd: projectRoot,
        allowNonZero: true,
      });
      const ignored = ci.ok && ci.stdout.trim().length > 0;
      ignoreChecks.push({ path: p, ignored, rule: ignored ? ci.stdout.trim() : null });
      if (!ignored && (blockState === 'valid-single-block' || apply)) {
        errors.push(`path is NOT ignored by git: ${p}`);
      }
    }

    const ls = execSafe(
      'git',
      [
        'ls-files',
        '--',
        'fp-docs/prototype-bases',
        'fp-docs/changes/*/prototype',
        'fp-docs/changes/*/prototype.html',
        'fp-docs/archive/*/prototype',
        'fp-docs/archive/*/prototype.html',
      ],
      { cwd: projectRoot, allowNonZero: true },
    );
    if (ls.ok && ls.stdout.trim()) {
      for (const line of ls.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)) {
        trackedPrototypes.push(toPosixPath(line));
      }
      if (trackedPrototypes.length > 0) {
        errors.push(`tracked prototype file(s) exist in git index: ${trackedPrototypes.join(', ')}`);
      }
    }
  } else {
    warnings.push('not a git repository; git check-ignore and git ls-files were not executed');
  }

  const needsBlockUpdate = existingText !== nextText && blockState !== 'corrupt-or-duplicate-markers';
  if (needsBlockUpdate && !apply) {
    errors.push(`fp-docs/.gitignore managed block requires update (state=${blockState}); re-run with --apply after approval`);
  }

  return makeResult({
    ok: errors.length === 0,
    status: errors.length === 0 ? 'protected' : 'blocked',
    summary:
      errors.length === 0
        ? `Prototype gitignore guard verified (${ignoreChecks.length} paths checked, 0 tracked).`
        : `Prototype gitignore guard BLOCKED: ${errors.length} issue(s).`,
    data: {
      gitignorePath: 'fp-docs/.gitignore',
      blockState,
      needsBlockUpdate,
      applied,
      isGitRepo,
      ignoreChecks,
      trackedPrototypes,
    },
    errors,
    warnings,
  });
}

export const COMMANDS = {
  validate: handleValidate,
  'hash-manifest': handleHashManifest,
  'gitignore-guard': handleGitignoreGuard,
};
