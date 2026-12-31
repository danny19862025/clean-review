import fs from 'node:fs';
import path from 'node:path';
import { createPathMatcher, splitGlobList } from '../globs.mjs';
import { maskSecrets } from '../scanner/secrets.mjs';

const MAX_FILE_BYTES = 64 * 1024;
const MAX_PER_FILE_CHARS = 4000;
const MAX_TOTAL_CHARS = 12000;
const MAX_RULE_FILES = 20;

const DIR_GUIDELINE_NAMES = [
  'REVIEW.md',
  'AGENTS.md',
  'CLAUDE.md',
  'GEMINI.md',
  '.claude/REVIEW.md',
  '.claude/CLAUDE.md',
  '.cursor/BUGBOT.md',
  '.cursorrules',
  '.greptile/rules.md',
];

const MANAGED_BLOCK_RE = /<!-- clean-review:start -->[\s\S]*?<!-- clean-review:end -->/g;

function toPosix(filePath) {
  return filePath.replace(/\\/g, '/');
}

function unquote(value) {
  const trimmed = value.trim();
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function isUsableGlob(glob) {
  if (!glob || glob.startsWith('!') || glob.includes(':')) return false;
  return !glob.split('/').includes('..');
}

function parseFrontmatterField(raw, fieldName) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) return { body: raw, globs: null };

  const body = raw.slice(match[0].length);
  const lines = match[1].split(/\r?\n/);
  const keyRe = new RegExp(`^${fieldName}\\s*:(.*)$`);

  for (let i = 0; i < lines.length; i++) {
    const keyMatch = lines[i].match(keyRe);
    if (!keyMatch) continue;
    const rest = keyMatch[1].trim();
    const values = [];
    if (rest) {
      const cleaned = rest.startsWith('[') && rest.endsWith(']') ? rest.slice(1, -1) : unquote(rest);
      for (const item of splitGlobList(cleaned)) values.push(unquote(item));
    } else {
      for (let j = i + 1; j < lines.length && /^\s*-\s+/.test(lines[j]); j++) {
        values.push(unquote(lines[j].replace(/^\s*-\s+/, '')));
      }
    }
    return { body, globs: values.filter(Boolean) };
  }
  return { body, globs: null };
}

function readGuidelineText(realRoot, absPath) {
  let stat;
  let realPath;
  try {
    stat = fs.lstatSync(absPath);
    if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return null;
    realPath = fs.realpathSync(absPath);
  } catch {
    return null;
  }
  if (!realPath.startsWith(`${realRoot}${path.sep}`)) return null;
  const buf = fs.readFileSync(realPath);
  if (buf.subarray(0, 1024).includes(0)) return null;
  return buf.toString('utf8');
}

function stripManagedAndTrim(text) {
  return maskSecrets(text.replace(MANAGED_BLOCK_RE, '')).trim();
}

function dirMatcher(baseDir) {
  if (!baseDir) return () => true;
  const prefix = `${baseDir}/`;
  return (relPath) => relPath.startsWith(prefix);
}

function globScopedMatcher(baseDir, globs) {
  const usable = globs.filter(isUsableGlob);
  if (usable.length === 0) return () => false;
  const matchers = usable.map(createPathMatcher);
  const prefix = baseDir ? `${baseDir}/` : '';
  return (relPath) => {
    if (prefix && !relPath.startsWith(prefix)) return false;
    const local = prefix ? relPath.slice(prefix.length) : relPath;
    return matchers.some((matches) => matches(local));
  };
}

function ancestorDirs(reviewedPaths) {
  const dirs = new Set(['']);
  for (const relPath of reviewedPaths) {
    let dir = path.posix.dirname(relPath);
    while (dir && dir !== '.') {
      dirs.add(dir);
      dir = path.posix.dirname(dir);
    }
  }
  return [...dirs].sort((a, b) => a.length - b.length || a.localeCompare(b));
}

function walkMarkdownFiles(rootDir, absDir, suffix, results) {
  if (!fs.existsSync(absDir) || results.length >= MAX_RULE_FILES) return;
  let entries;
  try {
    entries = fs.readdirSync(absDir, { withFileTypes: true });
  } catch {
    return;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (results.length >= MAX_RULE_FILES) break;
    const absPath = path.join(absDir, entry.name);
    if (entry.isDirectory()) walkMarkdownFiles(rootDir, absPath, suffix, results);
    else if (entry.isFile() && entry.name.endsWith(suffix)) {
      results.push(toPosix(path.relative(rootDir, absPath)));
    }
  }
}

function collectRuleDirCandidates(rootDir, baseDir, subDir, suffix, fieldName) {
  const relBase = baseDir ? `${baseDir}/${subDir}` : subDir;
  const found = [];
  walkMarkdownFiles(rootDir, path.join(rootDir, relBase), suffix, found);
  return found.map((relPath) => ({ relPath, baseDir, fieldName }));
}

function collectCandidates(rootDir, dirs) {
  const seen = new Set();
  const candidates = [];
  const add = (entry) => {
    if (seen.has(entry.relPath)) return;
    seen.add(entry.relPath);
    candidates.push(entry);
  };

  for (const dir of dirs) {
    for (const name of DIR_GUIDELINE_NAMES) {
      add({ relPath: dir ? `${dir}/${name}` : name, baseDir: dir, fieldName: null });
    }
    for (const rule of collectRuleDirCandidates(rootDir, dir, '.claude/rules', '.md', 'paths')) {
      add(rule);
    }
  }
  add({ relPath: '.github/copilot-instructions.md', baseDir: '', fieldName: null });
  for (const inst of collectRuleDirCandidates(rootDir, '', '.github/instructions', '.instructions.md', 'applyTo')) {
    if (path.posix.basename(inst.relPath) !== 'clean-review.instructions.md') add(inst);
  }
  return candidates;
}

function truncateText(text, limit) {
  if (text.length <= limit) return text;
  return `${text.slice(0, Math.max(0, limit - 20)).trimEnd()}\n... (truncated)`;
}

export function discoverGuidelines(rootDir, reviewedPaths, config) {
  if (!config.guidelines || reviewedPaths.length === 0) return [];
  const realRoot = fs.realpathSync(path.resolve(rootDir));
  const dirs = ancestorDirs(reviewedPaths);
  const candidates = collectCandidates(rootDir, dirs);
  const results = [];
  let remaining = MAX_TOTAL_CHARS;

  for (const { relPath, baseDir, fieldName } of candidates) {
    if (remaining < 200) break;
    if (config.isIgnored(relPath)) continue;
    const raw = readGuidelineText(realRoot, path.join(rootDir, relPath));
    if (raw === null) continue;

    const { body, globs } = fieldName ? parseFrontmatterField(raw, fieldName) : { body: raw, globs: null };
    const content = stripManagedAndTrim(body);
    if (!content) continue;

    const matches = globs !== null ? globScopedMatcher(baseDir, globs) : dirMatcher(baseDir);
    if (!reviewedPaths.some(matches)) continue;

    const scopeLabel = globs !== null
      ? globs.filter(isUsableGlob).join(', ')
      : baseDir ? `${baseDir}/**` : 'repository';
    const clipped = truncateText(content, Math.min(MAX_PER_FILE_CHARS, remaining));
    remaining -= clipped.length;
    results.push({ file: relPath, scopeLabel, content: clipped });
  }
  return results;
}
