import fs from 'node:fs';
import path from 'node:path';
import { collectChanges, describeNewFile, listRepoFiles, readStagedFile } from './gitChanges.mjs';
import { loadGitignore } from './gitignore.mjs';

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
const BINARY_SAMPLE_BYTES = 1024;

function toPosix(filePath) {
  return filePath.replace(/\\/g, '/');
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
  if (/\.(test|spec)\.[^.]+$/i.test(base) || /^test_.*\.py$/i.test(base) || /_test\.(py|go)$/i.test(base) ||
      /^(?:.*_)?tests?\.rs$/i.test(base)) {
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

function readTextFile(absPath) {
  const stat = fs.lstatSync(absPath);
  if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return null;
  return decodeText(fs.readFileSync(absPath));
}

function decodeText(buffer) {
  if (buffer.length > MAX_FILE_BYTES || buffer.subarray(0, BINARY_SAMPLE_BYTES).includes(0)) return null;
  return buffer.toString('utf8');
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

function walkDirectory(rootDir, currentDir, isIgnored, results) {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    const absPath = path.join(currentDir, entry.name);
    const relPosix = toPosix(path.relative(rootDir, absPath));

    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name) || isIgnored(`${relPosix}/`)) continue;
      walkDirectory(rootDir, absPath, isIgnored, results);
      continue;
    }
    if (entry.isFile() && !isIgnored(relPosix)) results.push(relPosix);
  }
}

function listAllFiles(rootDir) {
  const repoFiles = listRepoFiles(rootDir);
  if (repoFiles) return repoFiles;
  const results = [];
  walkDirectory(rootDir, rootDir, loadGitignore(rootDir), results);
  return results;
}

export function isExcludedPath(relPosix) {
  const baseName = path.posix.basename(relPosix);
  const ext = path.posix.extname(baseName).toLowerCase();
  if (baseName.startsWith('.gitignore') || isSkippedFileName(baseName, ext)) return true;
  return relPosix.split('/').some((segment) => IGNORED_DIRS.has(segment));
}

export function collectFiles(rootDir, options = {}) {
  const resolvedRoot = path.resolve(rootDir);
  assertDirectoryExists(resolvedRoot);
  const { diffRef = false, staged = false } = options;
  const scope = staged || diffRef ? collectChanges(resolvedRoot, { diffRef, staged }) : null;
  const candidates = scope
    ? [...scope.changes.values()].filter((c) => c.status !== 'deleted').map((c) => c.path)
    : listAllFiles(resolvedRoot);
  const binPaths = loadPackageBinPaths(resolvedRoot);

  const files = [];
  let skippedBinary = 0;

  for (const relPosix of candidates) {
    const absPath = path.join(resolvedRoot, relPosix);
    const baseName = path.posix.basename(relPosix);
    const ext = path.posix.extname(baseName).toLowerCase();

    if (isExcludedPath(relPosix)) {
      if (BINARY_EXTS.has(ext)) skippedBinary++;
      continue;
    }
    if (!staged && !fs.existsSync(absPath)) continue;

    const content = staged ? decodeText(readStagedFile(resolvedRoot, relPosix)) : readTextFile(absPath);
    if (content === null) {
      skippedBinary++;
      continue;
    }

    const change = scope?.changes.get(relPosix) ?? null;
    if (change && !change.edits) Object.assign(change, describeNewFile(content));

    files.push({
      absPath,
      relPath: relPosix,
      ext,
      content,
      change,
      isTest: isTestPath(relPosix),
      isCli: isCliPath(relPosix, binPaths),
    });
  }

  files.sort((a, b) => a.relPath.localeCompare(b.relPath));
  return { files, skippedBinary, scope };
}
