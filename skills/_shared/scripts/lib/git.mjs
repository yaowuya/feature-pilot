import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ValidationError,
  execSafe,
  findGitRoot,
  getBoolFlag,
  getStringFlag,
  isDir,
  isFile,
  makeResult,
  normalizePath,
  readText,
  sanitizeUrl,
  toPosixPath,
} from './common.mjs';

const FORBIDDEN_COMMIT_PATTERNS = [
  { label: 'env-secret', re: /(?:^|\/)\.env(?:\.[^/]+)?$/i },
  { label: 'codegraph-index', re: /(?:^|\/)\.codegraph(?:\/|$)/i },
  { label: 'prototype-base', re: /^fp-docs\/prototype-bases\// },
  { label: 'change-prototype', re: /^fp-docs\/(?:changes|archive)\/[^/]+\/prototype(?:\/|\.html$)/ },
];

const FORBIDDEN_MERGE_OPTIONS_RE = /(?:^|\s)(?:--squash|--allow-unrelated-histories|--no-verify)(?:\s|$)/;

function git(args, cwd, { noOptionalLocks = false } = {}) {
  const fullArgs = noOptionalLocks ? ['--no-optional-locks', ...args] : args;
  return execSafe('git', fullArgs, { cwd, allowNonZero: true });
}

function getGitConfig(key, cwd) {
  const res = git(['config', '--get', key], cwd);
  return res.ok ? res.stdout.trim() : null;
}

function getGitConfigAll(key, cwd) {
  const res = git(['config', '--get-all', key], cwd);
  return res.ok
    ? res.stdout
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
}

function parsePorcelainZ(stdout) {
  const entries = [];
  if (!stdout) return entries;
  const parts = stdout.split('\0');
  for (let i = 0; i < parts.length; i++) {
    const raw = parts[i];
    if (!raw) continue;
    const x = raw[0];
    const y = raw[1];
    const filePath = toPosixPath(raw.slice(3));
    entries.push({ x, y, status: `${x}${y}`, path: filePath });
    if (x === 'R' || x === 'C') i++;
  }
  return entries;
}

function detectPlatform(pushUrl) {
  if (!pushUrl) return 'unknown';
  const lower = pushUrl.toLowerCase();
  if (lower.includes('github.com')) return 'github';
  if (lower.includes('gitlab')) return 'gitlab';
  return 'unknown';
}

function inspectCodeStandardsInit(projectRoot) {
  const manifestPath = path.join(projectRoot, 'fp-docs', 'manifest.md');
  const result = { manifestExists: isFile(manifestPath), ends: {} };
  for (const end of ['backend', 'frontend']) {
    const file = path.join(projectRoot, 'fp-docs', 'settings', `${end}.md`);
    if (!isFile(file)) {
      result.ends[end] = { exists: false, initialized: false };
      continue;
    }
    const text = readText(file);
    const presetM = /^\s*-\s*Built-in preset:\s*(.+)$/im.exec(text);
    const projM = /^\s*-\s*Project rule sources:\s*(.+)$/im.exec(text);
    const preset = presetM ? presetM[1].trim() : null;
    const projectSources = projM ? projM[1].trim() : null;
    const presetValid = Boolean(
      preset &&
        /^(?:django|vue)$/i.test(preset.replace(/^`|`$/g, '').trim()),
    );
    const projectValid = Boolean(
      projectSources &&
        !/^(?:none|unknown|<.*>)$/i.test(projectSources.replace(/^`|`$/g, '').trim()),
    );
    result.ends[end] = {
      exists: true,
      preset,
      projectSources,
      initialized: presetValid || projectValid,
    };
  }
  return result;
}

function resolvePushRemote(branch, cwd, explicitRemote) {
  if (explicitRemote) return { remote: explicitRemote, source: 'explicit' };
  if (branch) {
    const brPush = getGitConfig(`branch.${branch}.pushRemote`, cwd);
    if (brPush) return { remote: brPush, source: `branch.${branch}.pushRemote` };
  }
  const pushDefault = getGitConfig('remote.pushDefault', cwd);
  if (pushDefault) return { remote: pushDefault, source: 'remote.pushDefault' };
  if (branch) {
    const brRemote = getGitConfig(`branch.${branch}.remote`, cwd);
    if (brRemote) return { remote: brRemote, source: `branch.${branch}.remote` };
  }
  const remotesRes = git(['remote'], cwd);
  const remotes = remotesRes.ok
    ? remotesRes.stdout
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
  if (remotes.length === 1) {
    return { remote: remotes[0], source: 'sole-remote', candidates: remotes };
  }
  return { remote: null, source: 'unresolved', candidates: remotes };
}

function handleCommitPreflight({ flags }) {
  const rootArg = getStringFlag(flags, 'root');
  const startDir = rootArg ? normalizePath(rootArg) : normalizePath(process.cwd());
  const projectRoot = findGitRoot(startDir);
  if (!projectRoot) {
    throw new ValidationError(`Not a git repository: ${startDir}`);
  }
  const mode = getStringFlag(flags, 'mode', { defaultValue: 'local' }).toLowerCase();
  const target = getStringFlag(flags, 'target');
  const explicitRemote = getStringFlag(flags, 'remote');
  const checkRemote = getBoolFlag(flags, 'check-remote', mode === 'push' || mode === 'pr');

  const errors = [];
  const warnings = [];

  const branchRes = git(['symbolic-ref', '--quiet', '--short', 'HEAD'], projectRoot);
  const branch = branchRes.ok ? branchRes.stdout.trim() : null;
  const detachedHead = !branch;
  const headRes = git(['rev-parse', '--verify', 'HEAD'], projectRoot);
  const headSha = headRes.ok ? headRes.stdout.trim() : null;

  const statusEntries = parsePorcelainZ(git(['status', '--porcelain=v1', '-z', '--untracked-files=all'], projectRoot).stdout);
  const staged = statusEntries.filter((e) => e.x !== ' ' && e.x !== '?').map((e) => e.path);
  const unstaged = statusEntries.filter((e) => e.y !== ' ' && e.y !== '?').map((e) => e.path);
  const untracked = statusEntries.filter((e) => e.status === '??').map((e) => e.path);

  const forbiddenHits = [];
  for (const e of statusEntries) {
    for (const pat of FORBIDDEN_COMMIT_PATTERNS) {
      if (pat.re.test(e.path)) {
        forbiddenHits.push({ path: e.path, reason: pat.label, staged: e.x !== ' ' && e.x !== '?' });
      }
    }
  }
  if (forbiddenHits.some((h) => h.staged)) {
    errors.push(
      `forbidden file(s) currently staged: ${forbiddenHits.filter((h) => h.staged).map((h) => h.path).join(', ')}`,
    );
  }

  const codeStandards = inspectCodeStandardsInit(projectRoot);
  const pushInfo = resolvePushRemote(branch, projectRoot, explicitRemote);
  const pushOptions = getGitConfigAll('push.pushOption', projectRoot);

  let pushUrls = [];
  let sanitizedPushUrl = null;
  let platform = 'unknown';
  let remoteDefaultBranch = null;
  let targetExistsExact = null;

  if (pushInfo.remote) {
    const urlRes = git(['remote', 'get-url', '--push', '--all', pushInfo.remote], projectRoot);
    if (urlRes.ok) {
      pushUrls = urlRes.stdout
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (pushUrls.length === 1) {
        sanitizedPushUrl = sanitizeUrl(pushUrls[0]);
        platform = detectPlatform(pushUrls[0]);
      } else if (pushUrls.length > 1 && (mode === 'push' || mode === 'pr')) {
        errors.push(`remote '${pushInfo.remote}' has multiple push URLs (${pushUrls.length}); must be unique`);
      }
    }
  } else if (mode === 'push' || mode === 'pr') {
    errors.push(`unable to uniquely determine push remote (candidates: ${pushInfo.candidates.join(', ') || 'none'})`);
  }

  if (detachedHead && (mode === 'push' || mode === 'pr')) {
    errors.push('detached HEAD cannot be pushed as a topic branch');
  }

  if (checkRemote && pushUrls.length === 1 && (mode === 'push' || mode === 'pr')) {
    const pushUrl = pushUrls[0];
    const symRes = git(['ls-remote', '--symref', pushUrl, 'HEAD'], projectRoot);
    if (symRes.ok) {
      const m = /^ref:\s+refs\/heads\/([^\t\r\n]+)\tHEAD$/m.exec(symRes.stdout);
      if (m) {
        remoteDefaultBranch = m[1];
        if (branch && branch === remoteDefaultBranch) {
          errors.push(`current branch '${branch}' is the remote default branch; refusing topic push`);
        }
      }
    } else {
      warnings.push(`ls-remote --symref HEAD failed: ${symRes.stderr.trim()}`);
    }

    if (mode === 'pr') {
      if (!target) {
        errors.push('PR/MR mode requires an explicitly selected --target branch');
      } else if (target === branch) {
        errors.push(`source branch '${branch}' and target branch '${target}' cannot be identical`);
      } else {
        const tgtRes = git(['ls-remote', '--exit-code', '--heads', pushUrl, `refs/heads/${target}`], projectRoot);
        const exactRef = `refs/heads/${target}`;
        const matchedLines = tgtRes.ok
          ? tgtRes.stdout
              .split(/\r?\n/)
              .map((l) => l.trim().split(/\s+/))
              .filter((cols) => cols.length >= 2 && cols[1] === exactRef)
          : [];
        targetExistsExact = matchedLines.length === 1;
        if (!targetExistsExact) {
          errors.push(`selected target branch '${exactRef}' not found as exact ref on remote push URL`);
        }
      }
    }
  }

  return makeResult({
    ok: errors.length === 0,
    status: errors.length === 0 ? 'pass' : 'blocked',
    summary:
      errors.length === 0
        ? `Commit preflight passed (branch=${branch || 'DETACHED'}, staged=${staged.length}, unstaged=${unstaged.length}, untracked=${untracked.length}).`
        : `Commit preflight BLOCKED: ${errors.length} issue(s).`,
    data: {
      projectRoot,
      mode,
      branch,
      detachedHead,
      headSha,
      staged,
      unstaged,
      untracked,
      forbiddenHits,
      codeStandards,
      pushRemote: pushInfo.remote,
      pushRemoteSource: pushInfo.source,
      pushRemoteCandidates: pushInfo.candidates || [],
      pushUrlSanitized: sanitizedPushUrl,
      platform,
      pushOptions,
      remoteDefaultBranch,
      target: target || null,
      targetExistsExact,
    },
    errors,
    warnings,
  });
}

function handleDbAuditTrigger({ flags }) {
  const rootArg = getStringFlag(flags, 'root');
  const startDir = rootArg ? normalizePath(rootArg) : normalizePath(process.cwd());
  const projectRoot = findGitRoot(startDir);
  if (!projectRoot) {
    throw new ValidationError(`Not a git repository: ${startDir}`);
  }

  const rawRes = git(
    ['diff', '--cached', '--raw', '-z', '--no-abbrev', '--no-renames', '--ita-invisible-in-index', '--no-relative', '--'],
    projectRoot,
  );
  if (!rawRes.ok) {
    throw new ValidationError(`git diff --cached --raw failed: ${rawRes.stderr}`);
  }

  const tokens = rawRes.stdout.split('\0');
  const stagedEntries = [];
  for (let i = 0; i + 1 < tokens.length; i += 2) {
    const meta = tokens[i];
    const filePath = tokens[i + 1];
    if (!meta || !filePath) continue;
    const parts = meta.replace(/^:/, '').split(' ');
    const status = parts[4] || '';
    stagedEntries.push({ status, path: toPosixPath(filePath), oldSha: parts[2], newSha: parts[3] });
  }

  const modelFiles = [];
  const migrationFiles = [];
  const patchFiles = [];

  for (const entry of stagedEntries) {
    const p = entry.path;
    if (/(?:^|\/)models\.py$/i.test(p) || /(?:^|\/)models\/[^/]+\.py$/i.test(p)) {
      modelFiles.push(entry);
    }
    if (/(?:^|\/)migrations\/(?!__init__\.py$)[^/]+\.py$/i.test(p)) {
      migrationFiles.push(entry);
    }
    if (/(?:^|\/)(?:migrate_patch|patches\/(?:dameng|oceanbase))\/.+\.py$/i.test(p)) {
      patchFiles.push(entry);
    }
  }

  const hooksPathCfg = getGitConfig('core.hooksPath', projectRoot);
  const gitCommonRes = git(['rev-parse', '--git-common-dir'], projectRoot);
  const defaultHooksDir = gitCommonRes.ok
    ? normalizePath(path.resolve(projectRoot, gitCommonRes.stdout.trim(), 'hooks'))
    : path.join(projectRoot, '.git', 'hooks');
  const effectiveHooksDir = hooksPathCfg
    ? normalizePath(path.resolve(projectRoot, hooksPathCfg))
    : defaultHooksDir;

  const hooks = {};
  for (const hookName of ['pre-commit', 'prepare-commit-msg', 'commit-msg', 'pre-merge-commit']) {
    const hp = path.join(effectiveHooksDir, hookName);
    hooks[hookName] = isFile(hp) ? toPosixPath(hp) : null;
  }

  const treeRes = git(['write-tree'], projectRoot);
  const headRes = git(['rev-parse', '--verify', 'HEAD'], projectRoot);
  const triggered = modelFiles.length > 0 || migrationFiles.length > 0 || patchFiles.length > 0;

  return makeResult({
    ok: true,
    status: triggered ? 'triggered' : 'not-applicable',
    summary: triggered
      ? `Database audit TRIGGERED: ${modelFiles.length} model(s), ${migrationFiles.length} migration(s), ${patchFiles.length} patch(es).`
      : `Database audit not triggered across ${stagedEntries.length} staged file(s).`,
    data: {
      triggered,
      baseHead: headRes.ok ? headRes.stdout.trim() : null,
      stagedTreeSha: treeRes.ok ? treeRes.stdout.trim() : null,
      stagedCount: stagedEntries.length,
      modelFiles,
      migrationFiles,
      patchFiles,
      effectiveHooksDir: toPosixPath(effectiveHooksDir),
      hooks,
    },
  });
}

function handleMergePreflight({ flags }) {
  const source = getStringFlag(flags, 'source', { required: true });
  const target = getStringFlag(flags, 'target', { required: true });
  const explicitRemote = getStringFlag(flags, 'remote');
  const rootArg = getStringFlag(flags, 'root');
  const projectRoot = findGitRoot(rootArg ? normalizePath(rootArg) : normalizePath(process.cwd()));
  if (!projectRoot) {
    throw new ValidationError('Not a git repository');
  }

  const errors = [];
  const warnings = [];

  for (const [label, br] of [['source', source], ['target', target]]) {
    if (!git(['check-ref-format', '--branch', br], projectRoot).ok) {
      errors.push(`invalid ${label} branch name: '${br}'`);
    }
  }
  if (source === target) {
    errors.push(`source and target branches must differ (both '${source}')`);
  }

  const srcShaRes = git(['rev-parse', '--verify', `refs/heads/${source}^{commit}`], projectRoot);
  const tgtShaRes = git(['rev-parse', '--verify', `refs/heads/${target}^{commit}`], projectRoot);
  if (!srcShaRes.ok) errors.push(`local source branch 'refs/heads/${source}' not found`);
  if (!tgtShaRes.ok) errors.push(`local target branch 'refs/heads/${target}' not found`);

  const branchRes = git(['symbolic-ref', '--quiet', '--short', 'HEAD'], projectRoot);
  const currentBranch = branchRes.ok ? branchRes.stdout.trim() : null;
  if (!currentBranch) errors.push('detached HEAD detected');

  const statusEntries = parsePorcelainZ(git(['status', '--porcelain=v1', '-z', '--untracked-files=all'], projectRoot).stdout);
  if (statusEntries.length > 0) {
    errors.push(`working tree is dirty (${statusEntries.length} path(s))`);
  }

  // Check in-progress git operations
  const gitDirRes = git(['rev-parse', '--git-dir'], projectRoot);
  const gitDir = gitDirRes.ok ? normalizePath(path.resolve(projectRoot, gitDirRes.stdout.trim())) : null;
  const inProgress = [];
  if (gitDir) {
    for (const marker of ['MERGE_HEAD', 'REBASE_HEAD', 'CHERRY_PICK_HEAD', 'BISECT_LOG', 'rebase-merge', 'rebase-apply']) {
      if (fs.existsSync(path.join(gitDir, marker))) inProgress.push(marker);
    }
  }
  if (inProgress.length > 0) {
    errors.push(`in-progress git operation detected: ${inProgress.join(', ')}`);
  }

  // Check worktree occupation for target & source
  const wtRes = git(['worktree', 'list', '--porcelain'], projectRoot);
  const occupied = {};
  if (wtRes.ok) {
    let curWt = null;
    for (const line of wtRes.stdout.split(/\r?\n/)) {
      if (line.startsWith('worktree ')) curWt = normalizePath(line.slice(9).trim());
      else if (line.startsWith('branch refs/heads/') && curWt) {
        const b = line.slice('branch refs/heads/'.length).trim();
        occupied[b] = curWt;
      }
    }
  }
  for (const br of [source, target]) {
    if (occupied[br] && occupied[br].toLowerCase() !== projectRoot.toLowerCase()) {
      errors.push(`branch '${br}' is checked out in another worktree: ${occupied[br]}`);
    }
  }

  // Check branch.<target>.mergeOptions
  const mergeOpts = getGitConfig(`branch.${target}.mergeOptions`, projectRoot);
  if (mergeOpts && FORBIDDEN_MERGE_OPTIONS_RE.test(mergeOpts)) {
    errors.push(`branch.${target}.mergeOptions contains disallowed flag: '${mergeOpts}'`);
  }

  // Check ignored untracked files that could be overwritten
  const ignoredRes = git(['ls-files', '--others', '--ignored', '--exclude-standard', '-z'], projectRoot);
  const ignoredCount = ignoredRes.ok ? ignoredRes.stdout.split('\0').filter(Boolean).length : 0;

  // Resolve remote for updating source branch
  let sourceRemote = null;
  let sourceRemoteReason = 'unresolved';
  if (explicitRemote) {
    sourceRemote = explicitRemote;
    sourceRemoteReason = 'explicit';
  } else {
    const upRemote = getGitConfig(`branch.${source}.remote`, projectRoot);
    const upMerge = getGitConfig(`branch.${source}.merge`, projectRoot);
    if (upRemote && upMerge === `refs/heads/${source}`) {
      sourceRemote = upRemote;
      sourceRemoteReason = 'same-name-upstream';
    } else {
      const allRemotes = (git(['remote'], projectRoot).stdout || '')
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (allRemotes.length === 1) {
        sourceRemote = allRemotes[0];
        sourceRemoteReason = 'sole-remote';
      }
    }
  }

  return makeResult({
    ok: errors.length === 0,
    status: errors.length === 0 ? 'pass' : 'blocked',
    summary:
      errors.length === 0
        ? `Merge preflight passed: ${source} -> ${target} (remote=${sourceRemote || 'none'}).`
        : `Merge preflight BLOCKED: ${errors.length} issue(s).`,
    data: {
      projectRoot,
      currentBranch,
      source,
      target,
      localSourceSha: srcShaRes.ok ? srcShaRes.stdout.trim() : null,
      localTargetSha: tgtShaRes.ok ? tgtShaRes.stdout.trim() : null,
      sourceRemote,
      sourceRemoteReason,
      mergeOptions: mergeOpts,
      ignoredFilesCount: ignoredCount,
      inProgress,
    },
    errors,
    warnings,
  });
}

function handleVerifyFetchHead({ flags }) {
  const branch = getStringFlag(flags, 'branch', { required: true });
  const rootArg = getStringFlag(flags, 'root');
  const projectRoot = findGitRoot(rootArg ? normalizePath(rootArg) : normalizePath(process.cwd()));
  if (!projectRoot) throw new ValidationError('Not a git repository');

  const fhPathRes = git(['rev-parse', '--git-path', 'FETCH_HEAD'], projectRoot);
  if (!fhPathRes.ok) throw new ValidationError('Failed to locate FETCH_HEAD');
  const fhPath = normalizePath(path.resolve(projectRoot, fhPathRes.stdout.trim()));
  if (!isFile(fhPath)) throw new ValidationError('FETCH_HEAD file does not exist');

  const lines = readText(fhPath)
    .split(/\r?\n/)
    .filter((l) => l.length > 0);
  const errors = [];
  let fetchedSha = null;

  if (lines.length !== 1) {
    errors.push(`FETCH_HEAD must contain exactly 1 record, found ${lines.length}`);
  } else {
    const parts = lines[0].split('\t');
    if (parts.length < 3) {
      errors.push('FETCH_HEAD line does not have 3 tab-separated fields');
    } else {
      const [sha, secondField, desc] = parts;
      if (secondField !== '') {
        errors.push(`FETCH_HEAD second tab field must be empty, got '${secondField}'`);
      }
      if (!desc.startsWith(`branch '${branch}' of `)) {
        errors.push(`FETCH_HEAD description '${desc}' does not match expected "branch '${branch}' of "`);
      }
      const verifyRes = git(['rev-parse', '--verify', 'FETCH_HEAD^{commit}'], projectRoot);
      const verifiedSha = verifyRes.ok ? verifyRes.stdout.trim() : null;
      if (!verifiedSha || verifiedSha !== sha) {
        errors.push(`FETCH_HEAD^{commit} (${verifiedSha || 'none'}) does not match recorded SHA (${sha})`);
      }
      fetchedSha = sha;
    }
  }

  let relation = 'unknown';
  let localSha = null;
  if (fetchedSha && errors.length === 0) {
    const localRes = git(['rev-parse', '--verify', `refs/heads/${branch}^{commit}`], projectRoot);
    if (localRes.ok) {
      localSha = localRes.stdout.trim();
      if (localSha === fetchedSha) {
        relation = 'equal';
      } else if (git(['merge-base', '--is-ancestor', localSha, fetchedSha], projectRoot).ok) {
        relation = 'behind-ff';
      } else if (git(['merge-base', '--is-ancestor', fetchedSha, localSha], projectRoot).ok) {
        relation = 'ahead';
      } else {
        relation = 'diverged';
      }
    }
  }

  return makeResult({
    ok: errors.length === 0,
    status: errors.length === 0 ? relation : 'blocked',
    summary:
      errors.length === 0
        ? `FETCH_HEAD verified for '${branch}': R=${fetchedSha.slice(0, 8)}, relation=${relation}.`
        : `FETCH_HEAD verification failed: ${errors.join('; ')}`,
    data: { branch, fetchedSha, localSha, relation },
    errors,
  });
}

function handleMergeState({ flags }) {
  const rootArg = getStringFlag(flags, 'root');
  const expectedT = getStringFlag(flags, 'expected-t');
  const expectedS = getStringFlag(flags, 'expected-s');
  const projectRoot = findGitRoot(rootArg ? normalizePath(rootArg) : normalizePath(process.cwd()));
  if (!projectRoot) throw new ValidationError('Not a git repository');

  const headRes = git(['rev-parse', '--verify', 'HEAD'], projectRoot);
  const head = headRes.ok ? headRes.stdout.trim() : null;
  const branchRes = git(['symbolic-ref', '--quiet', '--short', 'HEAD'], projectRoot);
  const branch = branchRes.ok ? branchRes.stdout.trim() : null;

  const mhPathRes = git(['rev-parse', '--git-path', 'MERGE_HEAD'], projectRoot);
  const mhPath = mhPathRes.ok ? normalizePath(path.resolve(projectRoot, mhPathRes.stdout.trim())) : null;
  const mergeHeads =
    mhPath && isFile(mhPath)
      ? readText(mhPath)
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

  const unmergedRes = git(['ls-files', '-u', '-z'], projectRoot);
  const unmergedPaths = [
    ...new Set(
      (unmergedRes.stdout || '')
        .split('\0')
        .filter(Boolean)
        .map((line) => toPosixPath(line.split('\t')[1] || '')),
    ),
  ].filter(Boolean);

  const checkRes = git(['diff', '--cached', '--check'], projectRoot);
  const treeRes = unmergedPaths.length === 0 ? git(['write-tree'], projectRoot) : { ok: false, stdout: '' };

  const errors = [];
  if (expectedT && head !== expectedT) {
    errors.push(`HEAD (${head}) != expected T (${expectedT})`);
  }
  if (expectedS) {
    if (mergeHeads.length !== 1 || mergeHeads[0] !== expectedS) {
      errors.push(`MERGE_HEAD (${mergeHeads.join(',') || 'none'}) != unique expected S (${expectedS})`);
    }
  }
  if (!checkRes.ok) {
    errors.push(`git diff --cached --check found conflict markers or whitespace errors`);
  }

  return makeResult({
    ok: errors.length === 0 && unmergedPaths.length === 0,
    status: unmergedPaths.length > 0 ? 'conflicts' : errors.length > 0 ? 'mismatch' : mergeHeads.length === 1 ? 'ready-to-commit' : 'no-active-merge',
    summary: `Merge state: branch=${branch || 'DETACHED'}, MERGE_HEAD=${mergeHeads.length}, unmerged=${unmergedPaths.length}.`,
    data: {
      branch,
      head,
      mergeHeads,
      unmergedPaths,
      stagedTreeSha: treeRes.ok ? treeRes.stdout.trim() : null,
      diffCheckClean: checkRes.ok,
      diffCheckOutput: checkRes.ok ? '' : checkRes.stdout.trim(),
    },
    errors,
  });
}

function handleMergePreview({ flags }) {
  const source = getStringFlag(flags, 'source', { required: true });
  const target = getStringFlag(flags, 'target', { required: true });
  const simulate = getBoolFlag(flags, 'simulate', false);
  const rootArg = getStringFlag(flags, 'root');
  const projectRoot = findGitRoot(rootArg ? normalizePath(rootArg) : normalizePath(process.cwd()));
  if (!projectRoot) throw new ValidationError('Not a git repository');

  const tRes = git(['rev-parse', '--verify', `refs/heads/${target}^{commit}`], projectRoot, { noOptionalLocks: true });
  const sRes = git(['rev-parse', '--verify', `refs/heads/${source}^{commit}`], projectRoot, { noOptionalLocks: true });
  if (!tRes.ok) throw new ValidationError(`target branch 'refs/heads/${target}' not found`);
  if (!sRes.ok) throw new ValidationError(`source branch 'refs/heads/${source}' not found`);
  const T = tRes.stdout.trim();
  const S = sRes.stdout.trim();

  let relation;
  if (git(['merge-base', '--is-ancestor', S, T], projectRoot, { noOptionalLocks: true }).ok) {
    relation = 'already-contained';
  } else if (git(['merge-base', '--is-ancestor', T, S], projectRoot, { noOptionalLocks: true }).ok) {
    relation = 'fast-forward';
  } else {
    relation = 'diverged-merge-commit';
  }

  let simulation = null;
  if (simulate && relation === 'diverged-merge-commit') {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-merge-preview-'));
    try {
      const cloneRes = execSafe('git', ['clone', '--no-local', '--no-checkout', projectRoot, tmpDir], {
        allowNonZero: true,
      });
      if (!cloneRes.ok) {
        simulation = { ok: false, error: `isolated clone failed: ${cloneRes.stderr.trim()}` };
      } else {
        const mtRes = git(['merge-tree', '--write-tree', '--name-only', '--no-messages', T, S], tmpDir);
        const outLines = mtRes.stdout
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);
        if (mtRes.exitCode === 0) {
          simulation = { ok: true, clean: true, treeSha: outLines[0] || null, conflictFiles: [] };
        } else if (mtRes.exitCode === 1) {
          simulation = { ok: true, clean: false, treeSha: outLines[0] || null, conflictFiles: outLines.slice(1) };
        } else {
          simulation = { ok: false, error: `merge-tree exited ${mtRes.exitCode}: ${mtRes.stderr.trim()}` };
        }
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  return makeResult({
    ok: !simulation || simulation.ok,
    status: relation,
    summary: `Merge preview ${source} (${S.slice(0, 8)}) -> ${target} (${T.slice(0, 8)}): ${relation}${simulation ? (simulation.clean ? ', simulated clean' : `, ${simulation.conflictFiles?.length || 0} conflict(s)`) : ''}.`,
    data: { source, target, T, S, relation, simulation },
  });
}

export const COMMANDS = {
  'commit-preflight': handleCommitPreflight,
  'db-audit-trigger': handleDbAuditTrigger,
  'merge-preflight': handleMergePreflight,
  'verify-fetch-head': handleVerifyFetchHead,
  'merge-state': handleMergeState,
  'merge-preview': handleMergePreview,
};
