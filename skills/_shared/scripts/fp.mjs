#!/usr/bin/env node
/**
 * FeaturePilot Unified Deterministic Script CLI.
 * Usage: node skills/_shared/scripts/fp.mjs <domain> <command> [flags]
 * Default behavior is strictly read-only; mutating operations require --apply.
 */
import {
  CliError,
  EXIT_ERROR,
  EXIT_OK,
  ValidationError,
  emitResult,
  getBoolFlag,
  makeResult,
  parseArgs,
} from './lib/common.mjs';

export const CLI_VERSION = '1.0.0';

const DOMAIN_LOADERS = {
  artifact: () => import('./lib/artifact.mjs'),
  gate: () => import('./lib/gate.mjs'),
  review: () => import('./lib/review.mjs'),
  git: () => import('./lib/git.mjs'),
  workspace: () => import('./lib/workspace.mjs'),
  prototype: () => import('./lib/prototype.mjs'),
  'ui-verify': () => import('./lib/ui-verify.mjs'),
  ledger: () => import('./lib/ledger.mjs'),
};

const HELP_TEXT = {
  version: CLI_VERSION,
  usage: 'node skills/_shared/scripts/fp.mjs <domain> <command> [flags]',
  globalFlags: ['--pretty', '--compact', '--help', '--version'],
  domains: {
    artifact: ['resolve', 'validate', 'sync-overview', 'next-task'],
    gate: ['check-ledger', 'check-archive'],
    review: ['verify-dispatch', 'scope-inventory', 'progress-state', 'visual-decision'],
    git: ['commit-preflight', 'db-audit-trigger', 'merge-preflight', 'verify-fetch-head', 'merge-state', 'merge-preview'],
    workspace: ['probe', 'freshness-check', 'freshness-update', 'env-probe'],
    prototype: ['validate', 'hash-manifest', 'gitignore-guard'],
    'ui-verify': ['hash-inputs', 'check-reuse', 'scan-mocks', 'check-evidence'],
    ledger: ['coverage-parse', 'next-id', 'module-review-check'],
  },
};

/** Dispatch a CLI invocation to its domain command, write JSON to stdout, and return the exit code (0/1/2). */
export async function runCli(argv) {
  const { positionals, flags } = parseArgs(argv);
  const pretty = getBoolFlag(flags, 'pretty', false);

  if (flags.version || positionals[0] === 'version') {
    return emitResult(
      makeResult({
        ok: true,
        status: 'ok',
        summary: `FeaturePilot CLI v${CLI_VERSION}`,
        data: { version: CLI_VERSION, node: process.version },
      }),
      { pretty },
    );
  }

  if (flags.help || positionals.length === 0 || positionals[0] === 'help') {
    return emitResult(
      makeResult({
        ok: true,
        status: 'ok',
        summary: 'FeaturePilot deterministic script CLI',
        data: HELP_TEXT,
      }),
      { pretty },
    );
  }

  const [domain, command, ...rest] = positionals;
  const loader = DOMAIN_LOADERS[domain];
  if (!loader) {
    return emitResult(
      makeResult({
        ok: false,
        status: 'error',
        summary: `Unknown domain: ${domain}`,
        errors: [`Unknown domain '${domain}'. Available domains: ${Object.keys(DOMAIN_LOADERS).join(', ')}`],
      }),
      { pretty },
    );
  }

  if (!command) {
    return emitResult(
      makeResult({
        ok: false,
        status: 'error',
        summary: `Missing command for domain '${domain}'`,
        data: { domain, commands: HELP_TEXT.domains[domain] },
        errors: [`Specify a command for '${domain}': ${HELP_TEXT.domains[domain].join(', ')}`],
      }),
      { pretty },
    );
  }

  try {
    const mod = await loader();
    const handler = mod.COMMANDS?.[command];
    if (!handler) {
      return emitResult(
        makeResult({
          ok: false,
          status: 'error',
          summary: `Unknown command: ${domain} ${command}`,
          data: { domain, commands: Object.keys(mod.COMMANDS || {}) },
          errors: [`Unknown command '${command}' in domain '${domain}'. Available: ${Object.keys(mod.COMMANDS || {}).join(', ')}`],
        }),
        { pretty },
      );
    }
    const result = await handler({ flags, args: rest });
    return emitResult(result, { pretty });
  } catch (err) {
    if (err instanceof ValidationError) {
      return emitResult(
        makeResult({
          ok: false,
          status: 'fail',
          summary: err.message,
          errors: [err.message],
        }),
        { pretty },
      );
    }
    if (err instanceof CliError) {
      return emitResult(
        makeResult({
          ok: false,
          status: 'error',
          summary: err.message,
          errors: [err.message],
        }),
        { pretty },
      );
    }
    return emitResult(
      makeResult({
        ok: false,
        status: 'error',
        summary: err?.message || String(err),
        errors: [err?.message || String(err)],
      }),
      { pretty },
    );
  }
}

const isDirectRun =
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop()) &&
  process.argv[1].replace(/\\/g, '/').endsWith('fp.mjs');

if (isDirectRun) {
  runCli(process.argv.slice(2)).then((code) => {
    process.exitCode = code ?? EXIT_OK;
  }).catch((err) => {
    process.stdout.write(`${JSON.stringify(makeResult({
      ok: false,
      status: 'error',
      summary: err?.message || String(err),
      errors: [err?.message || String(err)],
    }))}\n`);
    process.exitCode = EXIT_ERROR;
  });
}
