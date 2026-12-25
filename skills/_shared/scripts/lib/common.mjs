import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export const EXIT_OK = 0;
export const EXIT_ERROR = 1;
export const EXIT_FAILED = 2;

const PROTECTED_SEGMENT_RE = /^(?:\.env(?:\..*)?|\.git|\.ssh|\.auth)$/i;
const UNSAFE_CHAR_RE = /[\\:*?"<>|\x00-\x1f]/;

/**
 * Parse CLI arguments into positional arguments and a flag map.
 * Supports `--flag value`, `--flag=value`, boolean `--flag`, and repeatable flags.
 */
export function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (token.startsWith('--') && token.length > 2) {
      const eqIdx = token.indexOf('=');
      let key;
      let val;
      if (eqIdx !== -1) {
        key = token.slice(2, eqIdx);
        val = token.slice(eqIdx + 1);
      } else {
        key = token.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith('--')) {
          val = next;
          i++;
        } else {
          val = true;
        }
      }
      if (Object.prototype.hasOwnProperty.call(flags, key)) {
        if (Array.isArray(flags[key])) {
          flags[key].push(val);
        } else {
          flags[key] = [flags[key], val];
        }
      } else {
        flags[key] = val;
      }
    } else if (token === '-h') {
      flags.help = true;
    } else if (token === '-v') {
      flags.version = true;
    } else {
      positionals.push(token);
    }
  }
  return { positionals, flags };
}

/**
 * Extract a single string flag value, throwing on missing required flag.
 */
export function getStringFlag(flags, name, { required = false, defaultValue = undefined } = {}) {
  const raw = flags[name];
  if (raw === undefined || raw === false) {
    if (required) {
      throw new CliError(`Missing required flag: --${name}`);
    }
    return defaultValue;
  }
  if (raw === true) {
    throw new CliError(`Flag --${name} requires a value`);
  }
  const value = Array.isArray(raw) ? raw[raw.length - 1] : String(raw);
  if (required && !value.trim()) {
    throw new CliError(`Flag --${name} cannot be empty`);
  }
  return value;
}

/**
 * Extract a list of string values from a repeatable or comma-separated flag.
 */
export function getListFlag(flags, name) {
  const raw = flags[name];
  if (raw === undefined || raw === false || raw === true) return [];
  const items = Array.isArray(raw) ? raw : [raw];
  return items
    .flatMap((item) => String(item).split(','))
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Parse a boolean flag (`true`/`1`/`yes` or `false`/`0`/`no`), throwing CliError on invalid input. */
export function getBoolFlag(flags, name, defaultValue = false) {
  const raw = flags[name];
  if (raw === undefined) return defaultValue;
  if (typeof raw === 'boolean') return raw;
  const s = String(raw).trim().toLowerCase();
  if (s === 'true' || s === '1' || s === 'yes') return true;
  if (s === 'false' || s === '0' || s === 'no') return false;
  throw new CliError(`Invalid boolean value for --${name}: ${raw}`);
}

export class CliError extends Error {
  constructor(message, code = EXIT_ERROR) {
    super(message);
    this.name = 'CliError';
    this.exitCode = code;
  }
}

export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
    this.exitCode = EXIT_FAILED;
  }
}

/** Build the standard CLI JSON envelope `{ ok, status, summary, data, errors, warnings }`. */
export function makeResult({
  ok,
  status = ok ? 'pass' : 'fail',
  summary = '',
  data = {},
  errors = [],
  warnings = [],
}) {
  return { ok: Boolean(ok), status, summary, data, errors, warnings };
}

/** Serialize a CLI result envelope to stdout and map its status to process exit code (0/1/2). */
export function emitResult(result, { pretty = false } = {}) {
  const serialized = pretty ? JSON.stringify(result, null, 2) : JSON.stringify(result);
  process.stdout.write(`${serialized}\n`);
  if (result.ok) return EXIT_OK;
  return result.status === 'error' ? EXIT_ERROR : EXIT_FAILED;
}

/** Resolve a path to an absolute normalized form without trailing separators (except filesystem root). */
export function normalizePath(p) {
  const resolved = path.resolve(p);
  const parsed = path.parse(resolved);
  if (resolved === parsed.root) return resolved;
  return resolved.replace(/[\\/]+$/, '');
}

/** Convert backslashes in a path string to POSIX forward slashes. */
export function toPosixPath(p) {
  return p.replace(/\\/g, '/');
}

/** Compute a POSIX relative path from rootDir to targetPath, throwing ValidationError if targetPath escapes rootDir. */
export function toPosixRelative(rootDir, targetPath) {
  const rootNorm = normalizePath(rootDir);
  const targetNorm = normalizePath(targetPath);
  const rootCmp = process.platform === 'win32' ? rootNorm.toLowerCase() : rootNorm;
  const targetCmp = process.platform === 'win32' ? targetNorm.toLowerCase() : targetNorm;
  if (targetCmp === rootCmp) return '.';
  const prefix = rootCmp.endsWith(path.sep) ? rootCmp : rootCmp + path.sep;
  if (!targetCmp.startsWith(prefix)) {
    throw new ValidationError(`path escapes root directory: ${targetPath}`);
  }
  return toPosixPath(targetNorm.slice(rootNorm.length).replace(/^[\\/]+/, ''));
}

/** Return true if targetPath equals or lies inside rootDir (case-insensitive on Windows). */
export function isPathWithin(rootDir, targetPath) {
  const rootNorm = normalizePath(rootDir);
  const targetNorm = normalizePath(targetPath);
  const rootCmp = process.platform === 'win32' ? rootNorm.toLowerCase() : rootNorm;
  const targetCmp = process.platform === 'win32' ? targetNorm.toLowerCase() : targetNorm;
  const prefix = rootCmp.endsWith(path.sep) ? rootCmp : rootCmp + path.sep;
  return targetCmp === rootCmp || targetCmp.startsWith(prefix);
}

/**
 * Check whether an existing filesystem path is a symlink or Windows reparse point.
 */
export function isSymlinkOrReparse(targetPath) {
  try {
    const lst = fs.lstatSync(targetPath);
    if (lst.isSymbolicLink()) return true;
    // Detect Windows directory junctions where realpath differs from resolved path.
    if (process.platform === 'win32' && lst.isDirectory()) {
      const real = normalizePath(fs.realpathSync(targetPath));
      const full = normalizePath(targetPath);
      if (real.toLowerCase() !== full.toLowerCase()) {
        // Also compare parent realpath so a symlinked temp root doesn't cause false positives.
        const parentReal = normalizePath(fs.realpathSync(path.dirname(targetPath)));
        const expected = normalizePath(path.join(parentReal, path.basename(targetPath)));
        if (real.toLowerCase() !== expected.toLowerCase()) {
          return true;
        }
      }
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Validate and resolve a POSIX-style relative path under rootDir.
 * Rejects absolute paths, path traversal, Windows/control metacharacters,
 * protected segments (.env, .git, .ssh, .auth), and symlinks/reparse points.
 */
export function resolveSafeRelativePath(
  rootDir,
  relativePath,
  { allowRoot = false, blockProtected = true, label = 'path' } = {},
) {
  if (typeof relativePath !== 'string' || !relativePath.trim()) {
    throw new ValidationError(`invalid ${label}`);
  }
  const resolvedRoot = normalizePath(rootDir);
  if (allowRoot && relativePath === '.') {
    return resolvedRoot;
  }
  if (
    path.isAbsolute(relativePath) ||
    /^[A-Za-z]:/.test(relativePath) ||
    relativePath.startsWith('/') ||
    UNSAFE_CHAR_RE.test(relativePath)
  ) {
    throw new ValidationError(`unsafe path: ${relativePath}`);
  }
  const parts = relativePath.split('/');
  for (const part of parts) {
    if (!part || part === '.' || part === '..' || /[. ]$/.test(part)) {
      throw new ValidationError(`unsafe path: ${relativePath}`);
    }
    if (blockProtected && PROTECTED_SEGMENT_RE.test(part)) {
      throw new ValidationError(`unsafe path: protected data ${relativePath}`);
    }
  }
  let current = resolvedRoot;
  for (const part of parts) {
    current = path.join(current, part);
    if (fs.existsSync(current) || existsEvenIfBrokenSymlink(current)) {
      if (isSymlinkOrReparse(current)) {
        throw new ValidationError(`unsafe path: reparse-point ${relativePath}`);
      }
    }
  }
  const full = normalizePath(current);
  if (!isPathWithin(resolvedRoot, full)) {
    throw new ValidationError(`unsafe path: escapes root ${relativePath}`);
  }
  return full;
}

/** Return true if a directory entry exists at p, including dangling symlinks. */
export function existsEvenIfBrokenSymlink(p) {
  try {
    fs.lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

/** Return true if p exists and resolves to a regular file. */
export function isFile(p) {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

/** Return true if p exists and resolves to a directory. */
export function isDir(p) {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

/** Read a UTF-8 text file synchronously. */
export function readText(filePath) {
  return fs.readFileSync(filePath, 'utf8');
}

/** Write UTF-8 text synchronously, creating parent directories if needed. */
export function writeTextUtf8(filePath, content) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(filePath, content, { encoding: 'utf8' });
}

/**
 * Split text into lines matching .NET [IO.File]::ReadAllLines semantics
 * (final trailing newline does not add an extra empty line).
 */
export function splitLines(text) {
  if (text.length === 0) return [];
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines;
}

/** Return line count (ReadAllLines semantics) and UTF-16 character length for a file. */
export function getTextMetrics(filePath) {
  const text = readText(filePath);
  const lines = splitLines(text).length;
  return {
    lines,
    characters: text.length,
  };
}

/** Compute lowercase hex SHA-256 digest of a UTF-8 string. */
export function sha256Text(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

/** Compute lowercase hex SHA-256 digest of a file's raw bytes. */
export function sha256File(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

/**
 * Execute an external binary safely with argument array (never via shell).
 */
export function execSafe(bin, args = [], { cwd, timeoutMs = 30000, allowNonZero = false, env } = {}) {
  try {
    const stdout = execFileSync(bin, args, {
      cwd,
      timeout: timeoutMs,
      encoding: 'utf8',
      windowsHide: true,
      maxBuffer: 16 * 1024 * 1024,
      env: env ? { ...process.env, ...env } : process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { ok: true, exitCode: 0, stdout: stdout ?? '', stderr: '' };
  } catch (err) {
    const exitCode = typeof err.status === 'number' ? err.status : 1;
    const stdout = typeof err.stdout === 'string' ? err.stdout : (err.stdout ? err.stdout.toString('utf8') : '');
    const stderr = typeof err.stderr === 'string' ? err.stderr : (err.stderr ? err.stderr.toString('utf8') : '');
    const notFound = err.code === 'ENOENT';
    if (allowNonZero) {
      return {
        ok: false,
        exitCode,
        stdout,
        stderr: stderr || (notFound ? `command not found: ${bin}` : err.message),
        notFound,
      };
    }
    throw new CliError(`Command failed (${exitCode}): ${bin} ${args.join(' ')}\n${stderr || err.message}`);
  }
}

/** Resolve the enclosing Git repository root from startDir, or null outside a Git repo. */
export function findGitRoot(startDir) {
  const res = execSafe('git', ['rev-parse', '--show-toplevel'], {
    cwd: startDir,
    allowNonZero: true,
  });
  if (!res.ok) return null;
  const trimmed = res.stdout.trim();
  return trimmed ? normalizePath(trimmed) : null;
}

/** Mask embedded `user:pass@` credentials in a URL before displaying or logging it. */
export function sanitizeUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  return rawUrl.trim().replace(/^([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)([^/@\s]+)@/, '$1***@');
}

/** Recursively enumerate regular files under dir in deterministic sorted order, skipping excludeDirs. */
export function walkFiles(dir, { excludeDirs = new Set(), filter = null } = {}) {
  const out = [];
  if (!isDir(dir)) return out;
  const stack = [normalizePath(dir)];
  while (stack.length > 0) {
    const current = stack.pop();
    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (!excludeDirs.has(entry.name)) {
          stack.push(full);
        }
      } else if (entry.isFile()) {
        if (!filter || filter(full, entry.name)) {
          out.push(full);
        }
      }
    }
  }
  out.sort((a, b) => a.localeCompare(b));
  return out;
}
