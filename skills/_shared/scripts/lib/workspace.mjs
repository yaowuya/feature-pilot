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
  makeResult,
  normalizePath,
  readText,
  sha256File,
  sha256Text,
  splitLines,
  toPosixPath,
  writeTextUtf8,
} from './common.mjs';

const EXTERNAL_DOC_CANDIDATES = [
  { rel: 'CLAUDE.md', priority: 1 },
  { rel: '.claude/CLAUDE.md', priority: 1 },
  { rel: 'AGENTS.md', priority: 2 },
  { rel: '.agents/AGENTS.md', priority: 2 },
  { rel: 'GEMINI.md', priority: 3 },
  { rel: 'CURSOR.md', priority: 4 },
  { rel: '.cursorrules', priority: 4 },
];

const EXCLUDE_SCAN_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'build',
  'fp-docs',
  'examples',
  'benchmarks',
  '.venv',
  'venv',
  '__pycache__',
  '.pytest_cache',
  '.codegraph',
  '.next',
  '.nuxt',
]);

function readJsonSafe(filePath) {
  try {
    return JSON.parse(readText(filePath));
  } catch {
    return null;
  }
}

function detectBoundedStackSignals(projectRoot) {
  const candidates = [projectRoot];
  const entries = fs.readdirSync(projectRoot, { withFileTypes: true });
  for (const e of entries) {
    if (!e.isDirectory() || EXCLUDE_SCAN_DIRS.has(e.name) || e.name.startsWith('.')) continue;
    const sub = path.join(projectRoot, e.name);
    candidates.push(sub);
    if (['apps', 'packages', 'services', 'web', 'frontend', 'backend', 'ui', 'client', 'server'].includes(e.name.toLowerCase())) {
      try {
        for (const child of fs.readdirSync(sub, { withFileTypes: true })) {
          if (child.isDirectory() && !EXCLUDE_SCAN_DIRS.has(child.name) && !child.name.startsWith('.')) {
            candidates.push(path.join(sub, child.name));
          }
        }
      } catch {
        // ignore unreadable subdir
      }
    }
  }

  const frontendApps = [];
  const backendApps = [];
  const seenRoots = new Set();

  for (const dir of candidates) {
    const norm = normalizePath(dir);
    if (seenRoots.has(norm)) continue;
    seenRoots.add(norm);
    const appRoot = norm === projectRoot ? '.' : toPosixPath(path.relative(projectRoot, norm));

    const pkgPath = path.join(norm, 'package.json');
    if (isFile(pkgPath)) {
      const pkg = readJsonSafe(pkgPath);
      if (pkg) {
        const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
        const frameworks = [];
        for (const fw of ['vue', 'react', 'next', 'nuxt', 'svelte', '@angular/core']) {
          if (deps[fw]) frameworks.push({ name: fw, version: String(deps[fw]) });
        }
        const bundlers = [];
        for (const b of ['vite', 'webpack', 'rsbuild', 'esbuild', 'parcel']) {
          if (deps[b]) bundlers.push(b);
        }
        if (frameworks.length > 0 || isFile(path.join(norm, 'index.html')) || isFile(path.join(norm, 'vite.config.ts')) || isFile(path.join(norm, 'vite.config.js'))) {
          frontendApps.push({
            appRoot,
            packageJson: appRoot === '.' ? 'package.json' : `${appRoot}/package.json`,
            frameworks,
            bundlers,
            scripts: Object.keys(pkg.scripts || {}),
          });
        }
      }
    }

    const managePy = isFile(path.join(norm, 'manage.py'));
    const pyProject = isFile(path.join(norm, 'pyproject.toml'));
    const reqTxt = isFile(path.join(norm, 'requirements.txt'));
    const goMod = isFile(path.join(norm, 'go.mod'));
    const cargoToml = isFile(path.join(norm, 'Cargo.toml'));

    if (managePy || pyProject || reqTxt || goMod || cargoToml) {
      const signals = [];
      let djangoDetected = false;
      if (managePy) signals.push('manage.py');
      if (pyProject) {
        signals.push('pyproject.toml');
        if (/\bdjango\b/i.test(readText(path.join(norm, 'pyproject.toml')))) djangoDetected = true;
      }
      if (reqTxt) {
        signals.push('requirements.txt');
        if (/\bdjango\b/i.test(readText(path.join(norm, 'requirements.txt')))) djangoDetected = true;
      }
      if (goMod) signals.push('go.mod');
      if (cargoToml) signals.push('Cargo.toml');
      backendApps.push({ appRoot, signals, djangoCandidate: djangoDetected || managePy });
    }
  }

  return { frontendApps, backendApps };
}

function handleProbe({ flags }) {
  const rootArg = getStringFlag(flags, 'root');
  const startDir = rootArg ? normalizePath(rootArg) : normalizePath(process.cwd());
  const gitRoot = findGitRoot(startDir);
  const projectRoot = rootArg ? startDir : gitRoot || startDir;

  const fpDocsRoot = path.join(projectRoot, 'fp-docs');
  const manifestPath = path.join(fpDocsRoot, 'manifest.md');
  const settingsFiles = ['agent.md', 'frontend.md', 'backend.md', 'code-standards.md', 'prototype-style.md'].map(
    (name) => ({
      file: `fp-docs/settings/${name}`,
      exists: isFile(path.join(fpDocsRoot, 'settings', name)),
    }),
  );
  const intelFiles = ['project-facts.md', '.freshness.json', 'unknowns.md', 'decisions.md'].map((name) => ({
    file: `fp-docs/intel/${name}`,
    exists: isFile(path.join(fpDocsRoot, 'intel', name)),
  }));
  const legacyFiles = ['unknowns-and-decisions.md', 'refresh-policy.md', 'sdd-handoff.md']
    .filter((name) => isFile(path.join(fpDocsRoot, 'intel', name)))
    .map((name) => `fp-docs/intel/${name}`);

  const externalDocs = EXTERNAL_DOC_CANDIDATES.filter((c) => isFile(path.join(projectRoot, c.rel)));

  const changesDir = path.join(fpDocsRoot, 'changes');
  const activeChanges = isDir(changesDir)
    ? fs
        .readdirSync(changesDir, { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => {
          const d = path.join(changesDir, e.name);
          return {
            slug: e.name,
            hasPrd: isFile(path.join(d, 'prd.md')) || isDir(path.join(d, 'prd')),
            hasProposal: isFile(path.join(d, 'proposal.md')) || isDir(path.join(d, 'proposal')),
            hasDesign: isDir(path.join(d, 'design')),
            hasTasks: isDir(path.join(d, 'tasks')),
            hasProgress: isFile(path.join(d, '.fp-execute', 'progress.md')),
          };
        })
        .sort((a, b) => a.slug.localeCompare(b.slug))
    : [];

  const protoBasesDir = path.join(fpDocsRoot, 'prototype-bases');
  const prototypeBases = isDir(protoBasesDir)
    ? fs
        .readdirSync(protoBasesDir, { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => ({
          appId: e.name,
          manifest: `fp-docs/prototype-bases/${e.name}/manifest.json`,
          hasManifest: isFile(path.join(protoBasesDir, e.name, 'manifest.json')),
        }))
        .sort((a, b) => a.appId.localeCompare(b.appId))
    : [];

  const stack = detectBoundedStackSignals(projectRoot);
  const headRes = gitRoot ? execSafe('git', ['rev-parse', 'HEAD'], { cwd: projectRoot, allowNonZero: true }) : null;
  const dirtyRes = gitRoot ? execSafe('git', ['status', '--short'], { cwd: projectRoot, allowNonZero: true }) : null;

  return makeResult({
    ok: true,
    status: 'ok',
    summary: `Workspace probed at ${projectRoot} (manifest=${isFile(manifestPath)}, frontendApps=${stack.frontendApps.length}, backendApps=${stack.backendApps.length}, changes=${activeChanges.length}).`,
    data: {
      projectRoot,
      isGitRepo: Boolean(gitRoot),
      gitHead: headRes?.ok ? headRes.stdout.trim() : null,
      workingTree: dirtyRes?.ok ? (dirtyRes.stdout.trim() ? 'dirty' : 'clean') : 'unavailable',
      manifestExists: isFile(manifestPath),
      settingsFiles,
      intelFiles,
      legacyFiles,
      externalDocs,
      activeChanges,
      prototypeBases,
      stack,
    },
  });
}

function parseProjectFactsSections(factsText) {
  const lines = splitLines(factsText);
  const sections = [];
  let current = null;
  for (let i = 0; i < lines.length; i++) {
    const h2 = /^##\s+(.+?)\s*$/.exec(lines[i]);
    if (h2) {
      if (current) sections.push(current);
      const heading = h2[1].trim();
      const slug = heading
        .toLowerCase()
        .replace(/[^a-z0-9\u4e00-\u9fff]+/g, '-')
        .replace(/^-|-$/g, '');
      current = { heading, slug, lines: [] };
    } else if (current) {
      current.lines.push(lines[i]);
    }
  }
  if (current) sections.push(current);
  return sections.map((s) => {
    const body = s.lines.join('\n').trim();
    return { heading: s.heading, slug: s.slug, body, bodyHash: sha256Text(body) };
  });
}

function matchFactSection(sections, artifactSectionId) {
  const needle = String(artifactSectionId || '').trim().toLowerCase();
  const afterHash = needle.includes('#') ? needle.split('#').pop() : needle;
  return (
    sections.find(
      (s) =>
        s.heading.toLowerCase() === needle ||
        s.slug === needle ||
        s.heading.toLowerCase() === afterHash ||
        s.slug === afterHash,
    ) || null
  );
}

function computeSourceFingerprint(projectRoot, relPath, expectedSample = '') {
  const full = normalizePath(path.join(projectRoot, relPath));
  if (!isFile(full)) return { exists: false, fingerprint: null };
  if (/^[0-9a-f]{40}$/i.test(expectedSample)) {
    const blobRes = execSafe('git', ['hash-object', full], { cwd: projectRoot, allowNonZero: true });
    if (blobRes.ok) return { exists: true, fingerprint: blobRes.stdout.trim().toLowerCase(), kind: 'git-blob' };
  }
  return { exists: true, fingerprint: sha256File(full), kind: 'sha256' };
}

function handleFreshnessCheck({ flags }) {
  const rootArg = getStringFlag(flags, 'root');
  const projectRoot = rootArg ? normalizePath(rootArg) : findGitRoot(process.cwd()) || normalizePath(process.cwd());
  const factsPath = path.join(projectRoot, 'fp-docs', 'intel', 'project-facts.md');
  const metaPath = path.join(projectRoot, 'fp-docs', 'intel', '.freshness.json');

  if (!isFile(factsPath) && !isFile(metaPath)) {
    return makeResult({
      ok: true,
      status: 'absent',
      summary: 'No intel/project-facts.md or .freshness.json present (manifest-only workspace).',
      data: { projectFactsExists: false, metadataExists: false, sections: [] },
    });
  }
  if (!isFile(metaPath)) {
    return makeResult({
      ok: true,
      status: 'unknown',
      summary: 'intel/project-facts.md exists without .freshness.json; freshness is unknown.',
      data: { projectFactsExists: isFile(factsPath), metadataExists: false, sections: [] },
    });
  }

  const meta = readJsonSafe(metaPath);
  if (!meta || meta.schema !== 'fp-project-facts-freshness/v1' || !Array.isArray(meta.sections)) {
    throw new ValidationError('Invalid fp-docs/intel/.freshness.json schema');
  }
  const factsSections = isFile(factsPath) ? parseProjectFactsSections(readText(factsPath)) : [];

  const results = [];
  for (const entry of meta.sections) {
    const matched = matchFactSection(factsSections, entry.artifactSectionId);
    const bodyMatch = matched ? matched.bodyHash === String(entry.bodyHash || '').toLowerCase() : false;
    const changedSources = [];
    for (const src of entry.sources || []) {
      const live = computeSourceFingerprint(projectRoot, src.relativePath, src.fingerprint);
      if (!live.exists || live.fingerprint !== String(src.fingerprint || '').toLowerCase()) {
        changedSources.push({
          relativePath: src.relativePath,
          expected: src.fingerprint,
          actual: live.exists ? live.fingerprint : 'missing',
        });
      }
    }
    let liveStatus;
    if (!matched) {
      liveStatus = 'user-edit-conflict';
    } else if (!bodyMatch) {
      liveStatus = 'user-edit-conflict';
    } else if (changedSources.length > 0) {
      liveStatus = 'stale';
    } else {
      liveStatus = 'fresh';
    }
    results.push({
      artifactSectionId: entry.artifactSectionId,
      matchedHeading: matched?.heading || null,
      liveStatus,
      bodyMatch,
      currentBodyHash: matched?.bodyHash || null,
      recordedBodyHash: entry.bodyHash || null,
      changedSources,
    });
  }

  const counts = results.reduce((acc, r) => {
    acc[r.liveStatus] = (acc[r.liveStatus] || 0) + 1;
    return acc;
  }, {});

  return makeResult({
    ok: true,
    status: (counts['user-edit-conflict'] || 0) > 0 ? 'conflict' : (counts.stale || 0) > 0 ? 'stale' : 'fresh',
    summary: `Live freshness computed across ${results.length} section(s): fresh=${counts.fresh || 0}, stale=${counts.stale || 0}, conflict=${counts['user-edit-conflict'] || 0}.`,
    data: {
      projectFactsExists: isFile(factsPath),
      metadataExists: true,
      generatorVersion: meta.generatorVersion,
      generatedTime: meta.generatedTime,
      counts,
      sections: results,
    },
  });
}

function handleFreshnessUpdate({ flags }) {
  const rootArg = getStringFlag(flags, 'root');
  const apply = getBoolFlag(flags, 'apply', false);
  const selectedIds = new Set(getListFlag(flags, 'sections').map((s) => s.toLowerCase()));
  const genVersion = getStringFlag(flags, 'generator-version', { defaultValue: 'fp-cli/1.0.0' });
  const projectRoot = rootArg ? normalizePath(rootArg) : findGitRoot(process.cwd()) || normalizePath(process.cwd());
  const factsPath = path.join(projectRoot, 'fp-docs', 'intel', 'project-facts.md');
  const metaPath = path.join(projectRoot, 'fp-docs', 'intel', '.freshness.json');

  if (!isFile(factsPath)) {
    throw new ValidationError('fp-docs/intel/project-facts.md does not exist');
  }
  const existing = isFile(metaPath) ? readJsonSafe(metaPath) : null;
  const factsSections = parseProjectFactsSections(readText(factsPath));
  const nowIso = new Date().toISOString();

  const updatedSections = [];
  const baseSections = existing?.sections || factsSections.map((s) => ({ artifactSectionId: s.slug, sources: [] }));
  for (const entry of baseSections) {
    const idLower = String(entry.artifactSectionId).toLowerCase();
    const shouldUpdate = selectedIds.size === 0 || selectedIds.has(idLower);
    if (!shouldUpdate) {
      updatedSections.push(entry);
      continue;
    }
    const matched = matchFactSection(factsSections, entry.artifactSectionId);
    if (!matched) {
      throw new ValidationError(`Section '${entry.artifactSectionId}' not found in project-facts.md`);
    }
    const nextSources = (entry.sources || []).map((src) => {
      const live = computeSourceFingerprint(projectRoot, src.relativePath, src.fingerprint);
      if (!live.exists) {
        throw new ValidationError(`Referenced source file missing: ${src.relativePath}`);
      }
      return { relativePath: src.relativePath, fingerprint: live.fingerprint };
    });
    updatedSections.push({
      artifactSectionId: entry.artifactSectionId,
      bodyHash: matched.bodyHash,
      sources: nextSources,
    });
  }

  const nextMeta = {
    schema: 'fp-project-facts-freshness/v1',
    generatorVersion: genVersion,
    generatedTime: nowIso,
    sections: updatedSections,
  };
  if (apply) {
    writeTextUtf8(metaPath, `${JSON.stringify(nextMeta, null, 2)}\n`);
  }
  return makeResult({
    ok: true,
    status: apply ? 'updated' : 'preview',
    summary: apply
      ? `Updated fp-docs/intel/.freshness.json metadata for ${updatedSections.length} section(s).`
      : `Previewed metadata update for ${updatedSections.length} section(s); re-run with --apply after approval.`,
    data: { applied: apply, metadataPath: 'fp-docs/intel/.freshness.json', metadata: nextMeta },
  });
}

function probeCodegraph(projectRoot, checkStatus) {
  let cliAvailable = false;
  let version = null;
  let launcher = 'codegraph';

  const verRes = execSafe('codegraph', ['--version'], { cwd: projectRoot, allowNonZero: true, timeoutMs: 10000 });
  if (verRes.ok) {
    cliAvailable = true;
    version = verRes.stdout.trim();
  } else {
    const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const npmPrefixRes = execSafe(npmBin, ['prefix', '-g'], { cwd: projectRoot, allowNonZero: true, timeoutMs: 10000 });
    if (npmPrefixRes.ok) {
      const prefix = npmPrefixRes.stdout.trim();
      const candidate =
        process.platform === 'win32'
          ? path.join(prefix, 'codegraph.cmd')
          : path.join(prefix, 'bin', 'codegraph');
      if (isFile(candidate)) {
        const altVer = execSafe(candidate, ['--version'], { cwd: projectRoot, allowNonZero: true, timeoutMs: 10000 });
        if (altVer.ok) {
          cliAvailable = true;
          version = altVer.stdout.trim();
          launcher = candidate;
        }
      }
    }
  }

  const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const npmVerRes = execSafe(npmBin, ['--version'], { cwd: projectRoot, allowNonZero: true, timeoutMs: 10000 });
  const indexExists = isDir(path.join(projectRoot, '.codegraph'));
  const trackedRes = indexExists
    ? execSafe('git', ['ls-files', '--', '.codegraph'], { cwd: projectRoot, allowNonZero: true })
    : null;
  const indexGitTracked = Boolean(trackedRes?.ok && trackedRes.stdout.trim());

  let statusJson = null;
  let statusError = null;
  if (cliAvailable && indexExists && checkStatus) {
    const stRes = execSafe(launcher, ['status', projectRoot, '--json'], {
      cwd: projectRoot,
      allowNonZero: true,
      timeoutMs: 15000,
    });
    if (stRes.ok) {
      try {
        statusJson = JSON.parse(stRes.stdout);
      } catch {
        statusError = 'non-JSON output from codegraph status';
      }
    } else {
      statusError = stRes.stderr.trim() || `exit ${stRes.exitCode}`;
    }
  }

  return {
    cliAvailable,
    version,
    launcher: cliAvailable ? launcher : null,
    npmAvailable: npmVerRes.ok,
    npmVersion: npmVerRes.ok ? npmVerRes.stdout.trim() : null,
    indexExists,
    indexGitTracked,
    status: statusJson,
    statusError,
  };
}

function probeBrowser(projectRoot) {
  const projectRunners = [];
  const pkg = isFile(path.join(projectRoot, 'package.json')) ? readJsonSafe(path.join(projectRoot, 'package.json')) : null;
  if (pkg) {
    const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
    for (const r of ['@playwright/test', 'playwright', 'cypress', 'puppeteer', 'vitest']) {
      if (deps[r]) projectRunners.push({ name: r, version: String(deps[r]) });
    }
  }
  const pwCli = execSafe(process.platform === 'win32' ? 'playwright-cli.cmd' : 'playwright-cli', ['--version'], {
    cwd: projectRoot,
    allowNonZero: true,
    timeoutMs: 10000,
  });
  return {
    projectRunners,
    localPlaywrightCli: { available: pwCli.ok, version: pwCli.ok ? pwCli.stdout.trim() : null },
  };
}

function probeCoverage(projectRoot) {
  const configs = [];
  for (const rel of [
    'pyproject.toml',
    '.coveragerc',
    'pytest.ini',
    'setup.cfg',
    'tox.ini',
    'jest.config.js',
    'jest.config.ts',
    'vitest.config.ts',
    'vitest.config.js',
    '.nycrc',
    '.nycrc.json',
    '.gitlab-ci.yml',
  ]) {
    if (isFile(path.join(projectRoot, rel))) configs.push(rel);
  }
  const pytest = execSafe('pytest', ['--version'], { cwd: projectRoot, allowNonZero: true, timeoutMs: 10000 });
  const cov = execSafe('coverage', ['--version'], { cwd: projectRoot, allowNonZero: true, timeoutMs: 10000 });
  return {
    configFiles: configs,
    pytest: { available: pytest.ok, version: pytest.ok ? pytest.stdout.trim() : null },
    coveragePy: { available: cov.ok, version: cov.ok ? cov.stdout.trim() : null },
  };
}

function handleEnvProbe({ flags }) {
  const check = getStringFlag(flags, 'check', { defaultValue: 'all' }).toLowerCase();
  const rootArg = getStringFlag(flags, 'root');
  const checkStatus = getBoolFlag(flags, 'status', true);
  const projectRoot = rootArg ? normalizePath(rootArg) : findGitRoot(process.cwd()) || normalizePath(process.cwd());

  const data = { projectRoot };
  if (check === 'codegraph' || check === 'all') {
    data.codegraph = probeCodegraph(projectRoot, checkStatus);
  }
  if (check === 'browser' || check === 'all') {
    data.browser = probeBrowser(projectRoot);
  }
  if (check === 'coverage' || check === 'all') {
    data.coverage = probeCoverage(projectRoot);
  }
  return makeResult({
    ok: true,
    status: 'ok',
    summary: `Environment probe (${check}) completed for ${projectRoot}.`,
    data,
  });
}

export const COMMANDS = {
  probe: handleProbe,
  'freshness-check': handleFreshnessCheck,
  'freshness-update': handleFreshnessUpdate,
  'env-probe': handleEnvProbe,
};
