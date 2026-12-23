import fs from 'node:fs';
import path from 'node:path';
import { scanProject } from './scanner/scanEngine.mjs';
import { runVerification } from './verifier/verifyRunner.mjs';
import { installCleanReview, uninstallCleanReview } from './installer/installer.mjs';
import { ALL_PLATFORM_IDS, PLATFORMS, PLATFORM_BY_FLAG } from './installer/platforms.mjs';
import { formatReport } from './reporter.mjs';
import { handleLearn } from './project/learnCommand.mjs';
import { prepareReview, reportReview } from './review/reviewCommand.mjs';

const VERSION = '1.2.0';
const PLATFORM_FLAGS_LINE = PLATFORMS.map((p) => p.flag).join(' | ');

const HELP_TEXT = `clean-review v${VERSION}
Zero-dependency anti-vibe-code scanner, project verifier, and universal AI coding review kit.

Usage:
  clean-review scan [dir] [--diff [ref]] [--staged] [--strict] [--json]
  clean-review verify [dir] [--timeout <sec>] [--json]
  clean-review check [dir] [--diff [ref]] [--staged] [--strict] [--timeout <sec>] [--json]
  clean-review review [dir] [--diff [ref]] [--staged]
  clean-review review [dir] --report [--strict] [--json]
  clean-review learn [dir] --reason <text> [--path <glob>] [--rule <id> [--match <text>]]
  clean-review learn [dir] --list | --remove <id>
  clean-review install [--all | ${PLATFORM_FLAGS_LINE}] [--project <dir>] [--no-link]
  clean-review uninstall [--all | ${PLATFORM_FLAGS_LINE}] [--project <dir>]
  clean-review platforms
  clean-review --help | --version
`;

const VALUE_FLAGS = new Map([
  ['--project', 'projectDir'],
  ['--rule', 'rule'],
  ['--path', 'path'],
  ['--match', 'match'],
  ['--reason', 'reason'],
  ['--remove', 'remove'],
]);

function parseArgs(argv, cwd) {
  const flags = {
    diffRef: false,
    staged: false,
    strict: false,
    json: false,
    timeoutSec: 120,
    platforms: [],
    all: false,
    projectDir: null,
    skipLink: false,
    report: false,
    list: false,
    help: false,
    version: false,
  };
  const positionals = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') flags.help = true;
    else if (arg === '--version' || arg === '-v') flags.version = true;
    else if (arg === '--staged') flags.staged = true;
    else if (arg === '--strict') flags.strict = true;
    else if (arg === '--json') flags.json = true;
    else if (arg === '--all') flags.all = true;
    else if (arg === '--report') flags.report = true;
    else if (arg === '--list') flags.list = true;
    else if (arg === '--no-link') flags.skipLink = true;
    else if (PLATFORM_BY_FLAG.has(arg)) {
      const id = PLATFORM_BY_FLAG.get(arg);
      if (!flags.platforms.includes(id)) flags.platforms.push(id);
    } else if (arg.startsWith('--diff=')) {
      flags.diffRef = arg.slice('--diff='.length) || true;
    } else if (arg === '--diff') {
      const next = argv[i + 1];
      const looksLikeDir = next && !next.startsWith('-') && fs.existsSync(path.resolve(cwd, next));
      if (next && !next.startsWith('-') && (positionals.length >= 2 || !looksLikeDir)) {
        flags.diffRef = next;
        i++;
      } else {
        flags.diffRef = true;
      }
    } else if (arg === '--timeout' || arg.startsWith('--timeout=')) {
      const raw = arg.startsWith('--timeout=') ? arg.slice('--timeout='.length) : argv[++i];
      const val = Number(raw);
      if (!Number.isFinite(val) || val <= 0) {
        return { error: '--timeout requires a positive number of seconds.' };
      }
      flags.timeoutSec = val;
    } else if (VALUE_FLAGS.has(arg.split('=', 1)[0])) {
      const [name] = arg.split('=', 1);
      const val = arg.includes('=') ? arg.slice(name.length + 1) : argv[++i];
      if (!val) return { error: `${name} requires a value.` };
      flags[VALUE_FLAGS.get(name)] = val;
    } else if (arg.startsWith('-')) {
      return { error: `Unknown flag: ${arg}` };
    } else {
      positionals.push(arg);
    }
  }

  return { command: positionals[0] ?? null, target: positionals[1] ?? null, flags };
}

function resolveInstallTargets(flags) {
  if (flags.all || flags.platforms.length === 0) {
    return ALL_PLATFORM_IDS;
  }
  return flags.platforms;
}

function handleInstall(flags, stdout, stderr) {
  const targets = resolveInstallTargets(flags);
  const res = installCleanReview({
    targets,
    projectDir: flags.projectDir,
    skipLink: flags.skipLink,
  });
  stdout.write(`Installed clean-review (${targets.join(', ')}):\n`);
  for (const item of res.installed) stdout.write(`  + ${item}\n`);
  for (const warn of res.warnings) stderr.write(`Warning: ${warn}\n`);
  return 0;
}

function handleUninstall(flags, stdout) {
  const targets = resolveInstallTargets(flags);
  const res = uninstallCleanReview({ targets, projectDir: flags.projectDir });
  if (res.removed.length === 0) {
    stdout.write('Nothing to remove; clean-review was not installed for the selected targets.\n');
    return 0;
  }
  stdout.write('Removed clean-review files:\n');
  for (const item of res.removed) stdout.write(`  - ${item}\n`);
  return 0;
}

function handlePlatforms(stdout) {
  stdout.write('Supported AI coding platforms:\n');
  for (const p of PLATFORMS) {
    stdout.write(`  ${p.flag.padEnd(15)} ${p.label.padEnd(20)} ${p.summary}\n`);
  }
  return 0;
}

async function dispatchCommand(command, target, targetDir, flags, stdout, stderr) {
  if (command === 'platforms') {
    return handlePlatforms(stdout);
  }
  if (command === 'scan') {
    const scan = scanProject(targetDir, { diffRef: flags.diffRef, staged: flags.staged, strict: flags.strict });
    stdout.write(formatReport({ passed: scan.passed, scan }, { json: flags.json }));
    return scan.passed ? 0 : 1;
  }
  if (command === 'verify') {
    const verify = await runVerification(targetDir, { timeoutSec: flags.timeoutSec });
    stdout.write(formatReport({ passed: verify.passed, verify }, { json: flags.json }));
    return verify.passed ? 0 : 1;
  }
  if (command === 'check') {
    const scan = scanProject(targetDir, { diffRef: flags.diffRef, staged: flags.staged, strict: flags.strict });
    const verify = await runVerification(targetDir, { timeoutSec: flags.timeoutSec });
    const passed = scan.passed && verify.passed;
    stdout.write(formatReport({ passed, scan, verify }, { json: flags.json }));
    return passed ? 0 : 1;
  }
  if (command === 'review') {
    if (flags.report && (flags.diffRef || flags.staged)) {
      stderr.write('Error: --report uses the scope of the last review; drop --diff/--staged.\n');
      return 2;
    }
    return flags.report ? reportReview(targetDir, flags, stdout) : prepareReview(targetDir, flags, stdout);
  }
  if (command === 'learn') {
    return handleLearn(targetDir, flags, stdout);
  }
  if (command === 'install' || command === 'uninstall') {
    if (target) {
      stderr.write(`Error: Unexpected positional directory "${target}". Use --project <dir> to target a project directory.\n`);
      return 2;
    }
    return command === 'install' ? handleInstall(flags, stdout, stderr) : handleUninstall(flags, stdout);
  }

  stderr.write(`Unknown command: ${command}\nRun "clean-review --help" for usage.\n`);
  return 2;
}

export async function runCli(argv, io = {}) {
  const stdout = io.stdout ?? process.stdout;
  const stderr = io.stderr ?? process.stderr;
  const cwd = io.cwd ?? process.cwd();

  const parsed = parseArgs(argv, cwd);
  if (parsed.error) {
    stderr.write(`Error: ${parsed.error}\n`);
    return 2;
  }

  const { command, target, flags } = parsed;
  if (flags.version) {
    stdout.write(`${VERSION}\n`);
    return 0;
  }
  if (flags.help || !command || command === 'help') {
    stdout.write(HELP_TEXT);
    return 0;
  }

  const targetDir = target ? path.resolve(cwd, target) : cwd;
  try {
    return await dispatchCommand(command, target, targetDir, flags, stdout, stderr);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    stderr.write(`Error: ${message}\n`);
    return 1;
  }
}
