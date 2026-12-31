import { execFileSync } from 'node:child_process';

const MAX_GIT_OUTPUT_BYTES = 256 * 1024 * 1024;
const CONTEXT_LINES = 8;
const NOT_A_REPO = 'Target directory is not a git repository; omit --diff/--staged to scan all files.';
const STATUS_NAMES = { A: 'added', C: 'added', D: 'deleted', M: 'modified', R: 'renamed' };

export function runGit(rootDir, args, { encoding = 'utf8', input } = {}) {
  return execFileSync('git', args, {
    cwd: rootDir,
    encoding,
    input,
    maxBuffer: MAX_GIT_OUTPUT_BYTES,
    stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
  });
}

function gitSucceeds(rootDir, args) {
  try {
    runGit(rootDir, args);
    return true;
  } catch {
    return false;
  }
}

function splitNul(text) {
  return text.split('\0').filter(Boolean);
}

function assertGitRepo(rootDir) {
  try {
    if (runGit(rootDir, ['rev-parse', '--is-inside-work-tree']).trim() === 'true') return;
  } catch (err) {
    if (err.code === 'ENOENT') {
      throw new Error('git executable not found in PATH; omit --diff/--staged to scan all files.');
    }
  }
  throw new Error(NOT_A_REPO);
}

// Returns null when git cannot list the folder, so the caller walks it instead.
export function listRepoFiles(rootDir) {
  if (!gitSucceeds(rootDir, ['rev-parse', '--is-inside-work-tree'])) return null;
  if (gitSucceeds(rootDir, ['check-ignore', '-q', '.'])) return null;
  const listed = runGit(rootDir, ['ls-files', '--cached', '--others', '--exclude-standard', '-z']);
  return [...new Set(splitNul(listed))];
}

export function readStagedFile(rootDir, relPath) {
  return runGit(rootDir, ['show', `:./${relPath}`], { encoding: 'buffer' });
}

function resolveMergeBase(rootDir, ref) {
  if (ref.startsWith('-') || !gitSucceeds(rootDir, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`])) {
    throw new Error(`Invalid git ref "${ref}". Pass a single branch, tag, or commit.`);
  }
  try {
    return runGit(rootDir, ['merge-base', ref, 'HEAD']).trim();
  } catch {
    throw new Error(`"${ref}" and HEAD share no history. In a shallow clone, fetch the full history first.`);
  }
}

export function listBranchCommits(rootDir, diffRef, limit = 20) {
  if (typeof diffRef !== 'string') return [];
  try {
    const base = resolveMergeBase(rootDir, diffRef);
    const out = runGit(rootDir, ['log', '--format=%h %s', '-n', String(limit), `${base}..HEAD`]);
    return out.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  } catch {
    return [];
  }
}

function resolveDiffTarget(rootDir, { diffRef, staged }) {
  if (staged) return { args: ['--cached'], label: 'staged changes' };
  if (typeof diffRef === 'string') {
    return { args: [resolveMergeBase(rootDir, diffRef)], label: `changes since ${diffRef}` };
  }
  if (gitSucceeds(rootDir, ['rev-parse', '--verify', '--quiet', 'HEAD'])) {
    return { args: ['HEAD'], label: 'uncommitted changes' };
  }
  const emptyTree = runGit(rootDir, ['hash-object', '-t', 'tree', '--stdin'], { input: '' }).trim();
  return { args: [emptyTree], label: 'uncommitted changes' };
}

function parseNameStatus(output) {
  const fields = output.split('\0');
  const entries = [];
  let i = 0;
  while (fields[i]) {
    const code = fields[i][0];
    const hasOldPath = code === 'R' || code === 'C';
    const oldPath = hasOldPath ? fields[i + 1] : null;
    entries.push({ status: STATUS_NAMES[code], oldPath, path: fields[i + (hasOldPath ? 2 : 1)] });
    i += hasOldPath ? 3 : 2;
  }
  return entries;
}

// An edit is one run of +/- lines. For a pure deletion `start` is the surviving line just above.
function parseFilePatch(patch) {
  const rows = [];
  const edits = [];
  let newLine = 0;
  let edit = null;

  for (const text of patch.split('\n')) {
    const header = text.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/);
    if (header) {
      newLine = header[2] === '0' ? Number(header[1]) + 1 : Number(header[1]);
      rows.push({ kind: 'hunk', line: null, text: '' });
      edit = null;
      continue;
    }
    const marker = text[0];
    if (rows.length === 0 || !['+', '-', ' '].includes(marker)) continue;
    if (marker === ' ') {
      edit = null;
      rows.push({ kind: ' ', line: newLine++, text: text.slice(1) });
      continue;
    }
    if (!edit) {
      edit = { start: newLine - 1, added: 0, removed: 0 };
      edits.push(edit);
    }
    if (marker === '+') {
      if (edit.added === 0) edit.start = newLine;
      edit.added++;
      rows.push({ kind: '+', line: newLine++, text: text.slice(1) });
    } else {
      edit.removed++;
      rows.push({ kind: '-', line: null, text: text.slice(1) });
    }
  }
  return { rows, edits };
}

export function describeNewFile(content) {
  const lines = content.split('\n');
  if (lines.at(-1) === '') lines.pop();
  return {
    rows: [
      { kind: 'hunk', line: null, text: '' },
      ...lines.map((text, i) => ({ kind: '+', line: i + 1, text })),
    ],
    edits: lines.length > 0 ? [{ start: 1, added: lines.length, removed: 0 }] : [],
  };
}

export function collectChanges(rootDir, options) {
  assertGitRepo(rootDir);
  const { args, label } = resolveDiffTarget(rootDir, options);
  const diffArgs = [
    '-c', 'diff.suppressBlankEmpty=false', 'diff', '--relative', '-M',
    '--diff-filter=ACDMR', '--ignore-submodules=all', '--no-ext-diff', '--no-textconv', '--no-color',
  ];
  const entries = parseNameStatus(runGit(rootDir, [...diffArgs, '--name-status', '-z', ...args, '--']));
  const patches = runGit(rootDir, [...diffArgs, '--patch', `-U${CONTEXT_LINES}`, ...args, '--'])
    .split(/^diff --git .*$/m)
    .slice(1);
  if (patches.length !== entries.length) {
    throw new Error('Could not match the git diff to its file list; files may have changed during the run.');
  }

  const changes = new Map();
  entries.forEach((entry, i) => changes.set(entry.path, { ...entry, ...parseFilePatch(patches[i]) }));

  if (!options.staged) {
    for (const relPath of splitNul(runGit(rootDir, ['ls-files', '--others', '--exclude-standard', '-z']))) {
      changes.set(relPath, { status: 'added', oldPath: null, path: relPath, rows: null, edits: null });
    }
  }
  return { label, changes };
}

function editTouches(edit, start, end) {
  if (edit.added === 0) return start <= edit.start && edit.start < end;
  return start <= edit.start + edit.added - 1 && edit.start <= end;
}

export function isFindingInChange(finding, change) {
  const end = finding.endLine ?? finding.line;
  const touching = change.edits.filter((edit) => editTouches(edit, finding.line, end));
  if (!finding.size) return touching.length > 0;

  const growth = touching.reduce((sum, edit) => sum + edit.added - edit.removed, 0);
  return finding.size.actual - growth <= finding.size.limit;
}
