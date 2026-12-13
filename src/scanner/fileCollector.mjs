import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'build',
  'out',
  '.next',
  '.nuxt',
  '.output',
  'coverage',
  '__pycache__',
  '.venv',
  'venv',
  'vendor',
  'target',
  '.superpowers',
]);

const IGNORED_FILES = new Set([
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'bun.lockb',
  'poetry.lock',
  'Cargo.lock',
  'composer.lock',
  'Gemfile.lock',
  '.DS_Store',
]);

const BINARY_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.ico', '.webp', '.bmp', '.svg',
  '.mp4', '.mp3', '.wav', '.mov', '.avi',
  '.pdf', '.zip', '.tar', '.gz', '.7z', '.rar',
  '.woff', '.woff2', '.ttf', '.eot', '.otf',
  '.exe', '.dll', '.so', '.dylib', '.bin', '.wasm',
  '.db', '.db-wal', '.db-shm', '.sqlite', '.sqlite3',
  '.pyc', '.pyo', '.class', '.o', '.a',
]);

const MAX_FILE_BYTES = 1024 * 1024;

function toPosix(filePath) {
  return filePath.replace(/\\/g, '/');
}

function escapeRegex(str) {
  return str.replace(/[.+^${}()|[\]\\]/g, '\\$&');
}

function compileGitignoreRules(rootDir) {
  const gitignorePath = path.join(rootDir, '.gitignore');
  if (!fs.existsSync(gitignorePath)) return [];

  const rules = [];
  const raw = fs.readFileSync(gitignorePath, 'utf8');
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('!')) continue;

    const dirOnly = line.endsWith('/');
    const cleaned = line.replace(/^\/+/, '').replace(/\/+$/, '');
    if (!cleaned) continue;

    const anchored = line.startsWith('/') || cleaned.includes('/');
    const globPattern = escapeRegex(cleaned)
      .replace(/\\\*\\\*/g, '.*')
      .replace(/\\\*/g, '[^/]*')
      .replace(/\\\?/g, '[^/]');

    const regex = anchored
      ? new RegExp(`^${globPattern}(?:/.*)?$`)
      : new RegExp(`(?:^|/)${globPattern}(?:/.*)?$`);

    rules.push({ regex, dirOnly });
  }
  return rules;
}

function isIgnoredByGitignore(relPosix, isDir, rules) {
  for (const rule of rules) {
    if (rule.dirOnly && !isDir) {
      if (rule.regex.test(relPosix)) return true;
      continue;
    }
    if (rule.regex.test(relPosix)) return true;
  }
  return false;
}

function loadPackageBinPaths(rootDir) {
  const pkgPath = path.join(rootDir, 'package.json');
  const bins = new Set();
  if (!fs.existsSync(pkgPath)) return bins;

  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    if (typeof pkg.bin === 'string') {
      bins.add(toPosix(pkg.bin).replace(/^\.\//, ''));
    } else if (pkg.bin && typeof pkg.bin === 'object') {
      for (const value of Object.values(pkg.bin)) {
        if (typeof value === 'string') {
          bins.add(toPosix(value).replace(/^\.\//, ''));
        }
      }
    }
  } catch (err) {
    if (err instanceof SyntaxError) return bins;
    throw err;
  }
  return bins;
}

function isTestPath(relPosix) {
  const base = path.posix.basename(relPosix);
  if (/\.(test|spec)\.[^.]+$/i.test(base) || /^test_.*\.py$/i.test(base) || /_test\.(py|go)$/i.test(base)) {
    return true;
  }
  const segments = relPosix.split('/');
  return segments.some((seg) => seg === 'test' || seg === 'tests' || seg === '__tests__' || seg === 'fixtures');
}

function isCliPath(relPosix, binPaths) {
  if (binPaths.has(relPosix)) return true;
  if (relPosix.startsWith('bin/')) return true;
  const base = path.posix.basename(relPosix);
  return /^cli\.[^.]+$/i.test(base);
}

function isSkippedFileName(baseName, ext) {
  if (IGNORED_FILES.has(baseName)) return true;
  if (BINARY_EXTS.has(ext)) return true;
  if (/\.(min|bundle)\.(js|mjs|cjs|css)$/i.test(baseName)) return true;
  if (baseName.endsWith('.map')) return true;
  return false;
}

function isBinaryOrTooLarge(absPath) {
  const stat = fs.statSync(absPath);
  if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return true;
  if (stat.size === 0) return false;

  const fd = fs.openSync(absPath, 'r');
  try {
    const sampleSize = Math.min(stat.size, 1024);
    const buf = Buffer.alloc(sampleSize);
    fs.readSync(fd, buf, 0, sampleSize, 0);
    for (let i = 0; i < sampleSize; i++) {
      if (buf[i] === 0) return true;
    }
    return false;
  } finally {
    fs.closeSync(fd);
  }
}

function runGit(rootDir, args) {
  return execFileSync('git', args, {
    cwd: rootDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function assertDirectoryExists(resolvedRoot) {
  let stat;
  try {
    stat = fs.statSync(resolvedRoot);
  } catch {
    throw new Error(`Target directory does not exist: ${resolvedRoot}`);
  }
  if (!stat.isDirectory()) {
    throw new Error(`Target path is not a directory: ${resolvedRoot}`);
  }
}

function assertGitRepo(rootDir) {
  try {
    const out = runGit(rootDir, ['rev-parse', '--is-inside-work-tree']).trim();
    if (out !== 'true') {
      throw new Error('Target directory is not a git repository; omit --diff/--staged to scan all files.');
    }
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      throw new Error('git executable not found in PATH; omit --diff/--staged to scan all files.');
    }
    throw new Error('Target directory is not a git repository; omit --diff/--staged to scan all files.');
  }
}

function hasHeadCommit(rootDir) {
  try {
    runGit(rootDir, ['rev-parse', '--verify', 'HEAD']);
    return true;
  } catch {
    return false;
  }
}

function addLines(set, text) {
  for (const line of text.split(/\r?\n/)) {
    if (line.trim()) set.add(toPosix(line.trim()));
  }
}

function collectGitScopedRelPaths(rootDir, { diffRef, staged }) {
  assertGitRepo(rootDir);
  const paths = new Set();

  if (staged) {
    addLines(paths, runGit(rootDir, ['diff', '--cached', '--relative', '--name-only', '--diff-filter=ACMR']));
    return [...paths];
  }

  if (typeof diffRef === 'string' && diffRef.length > 0) {
    try {
      addLines(paths, runGit(rootDir, ['diff', '--relative', '--name-only', '--diff-filter=ACMR', diffRef]));
    } catch {
      throw new Error(`Invalid git ref or git diff failed for "${diffRef}".`);
    }
  } else if (hasHeadCommit(rootDir)) {
    addLines(paths, runGit(rootDir, ['diff', '--relative', '--name-only', '--diff-filter=ACMR', 'HEAD']));
  } else {
    addLines(paths, runGit(rootDir, ['diff', '--cached', '--relative', '--name-only', '--diff-filter=ACMR']));
    addLines(paths, runGit(rootDir, ['diff', '--relative', '--name-only', '--diff-filter=ACMR']));
  }

  addLines(paths, runGit(rootDir, ['ls-files', '--others', '--exclude-standard']));
  return [...paths];
}

function walkDirectory(rootDir, currentDir, gitignoreRules, results) {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    const absPath = path.join(currentDir, entry.name);
    const relPosix = toPosix(path.relative(rootDir, absPath));

    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      if (isIgnoredByGitignore(relPosix, true, gitignoreRules)) continue;
      walkDirectory(rootDir, absPath, gitignoreRules, results);
      continue;
    }

    if (!entry.isFile()) continue;
    if (isIgnoredByGitignore(relPosix, false, gitignoreRules)) continue;
    results.push(relPosix);
  }
}

export function collectFiles(rootDir, options = {}) {
  const resolvedRoot = path.resolve(rootDir);
  assertDirectoryExists(resolvedRoot);
  const { diffRef = false, staged = false } = options;
  const gitignoreRules = compileGitignoreRules(resolvedRoot);
  const binPaths = loadPackageBinPaths(resolvedRoot);

  let candidateRelPaths;
  if (staged || diffRef) {
    candidateRelPaths = collectGitScopedRelPaths(resolvedRoot, { diffRef, staged });
  } else {
    candidateRelPaths = [];
    walkDirectory(resolvedRoot, resolvedRoot, gitignoreRules, candidateRelPaths);
  }

  const files = [];
  let skippedBinary = 0;

  for (const relPosix of candidateRelPaths) {
    const absPath = path.join(resolvedRoot, relPosix);
    if (!fs.existsSync(absPath)) continue;

    const baseName = path.posix.basename(relPosix);
    const ext = path.posix.extname(baseName).toLowerCase();

    if (baseName.startsWith('.gitignore')) continue;
    if (isSkippedFileName(baseName, ext)) {
      if (BINARY_EXTS.has(ext)) skippedBinary++;
      continue;
    }

    const segments = relPosix.split('/');
    if (segments.some((seg) => IGNORED_DIRS.has(seg))) continue;

    if (isBinaryOrTooLarge(absPath)) {
      skippedBinary++;
      continue;
    }

    files.push({
      absPath,
      relPath: relPosix,
      ext,
      isTest: isTestPath(relPosix),
      isCli: isCliPath(relPosix, binPaths),
    });
  }

  files.sort((a, b) => a.relPath.localeCompare(b.relPath));
  return { files, skippedBinary };
}
