import fs from 'node:fs';
import path from 'node:path';
import { SEVERITIES } from '../scanner/severity.mjs';
import { maskSecrets } from '../scanner/secrets.mjs';
import { isExcludedPath } from '../scanner/fileCollector.mjs';
import { readStagedFile } from '../scanner/gitChanges.mjs';
import { isNonEmptyString, isPlainObject } from '../project/jsonFile.mjs';

const REQUIRED_TEXT = ['file', 'title', 'detail', 'fix'];
const MAX_OUTSIDE_FILE_BYTES = 1024 * 1024;
export const MERGE_RISK_LEVELS = ['MINIMAL', 'LOW', 'MODERATE', 'HIGH', 'CRITICAL'];

// Removed code has no line of its own, so the surviving lines on either side stand in for it.
function isChangedLine(change, line) {
  if (change.status === 'deleted') return true;
  return change.edits.some((edit) => {
    if (edit.added === 0) return line === edit.start || line === edit.start + 1;
    const margin = edit.removed > 0 ? 1 : 0;
    return line >= edit.start - margin && line <= edit.start + edit.added - 1 + margin;
  });
}

function isSafeRelativePosix(relPath) {
  if (relPath.startsWith('/') || relPath.includes('\\') || relPath.includes('\0')) return false;
  return !relPath.split('/').some((seg) => seg === '' || seg === '.' || seg === '..');
}

function decodeFileLines(buf, relPath) {
  if (buf.length > MAX_OUTSIDE_FILE_BYTES) return { error: `${relPath} is too large to verify` };
  if (buf.subarray(0, 1024).includes(0)) return { error: `${relPath} is a binary file` };
  const lines = buf.toString('utf8').split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  return { lines };
}

function readOutsideFileLines(rootDir, relPath, config, staged) {
  if (!rootDir) return { error: 'outside-diff findings require a workspace root' };
  if (!isSafeRelativePosix(relPath) || isExcludedPath(relPath) || config?.isIgnored(relPath)) {
    return { error: `${relPath} is not a reviewable project file` };
  }
  if (staged) {
    try {
      return decodeFileLines(readStagedFile(rootDir, relPath), relPath);
    } catch {
      return { error: `${relPath} does not exist in the git index` };
    }
  }
  const resolvedRoot = path.resolve(rootDir);
  const absPath = path.resolve(resolvedRoot, relPath);
  if (!absPath.startsWith(`${resolvedRoot}${path.sep}`)) {
    return { error: `${relPath} escapes the repository root` };
  }
  let stat;
  let realRoot;
  let realPath;
  try {
    stat = fs.lstatSync(absPath);
    if (!stat.isFile() || stat.size > MAX_OUTSIDE_FILE_BYTES) {
      return { error: `${relPath} is not a readable text file` };
    }
    realRoot = fs.realpathSync(resolvedRoot);
    realPath = fs.realpathSync(absPath);
  } catch {
    return { error: `${relPath} does not exist` };
  }
  if (!realPath.startsWith(`${realRoot}${path.sep}`)) {
    return { error: `${relPath} escapes the repository root` };
  }
  return decodeFileLines(fs.readFileSync(realPath), relPath);
}

// Masks the text as a whole, because a private key body is only recognisable next to its header.
function snippetAt(texts, index) {
  return (maskSecrets(texts.join('\n')).split('\n')[index] ?? '').trim();
}

function validateFinding(raw, changes, context) {
  if (!isPlainObject(raw)) return { error: 'is not an object' };
  const missing = REQUIRED_TEXT.find((field) => !isNonEmptyString(raw[field]));
  if (missing) return { error: `has no "${missing}" text` };
  if (!SEVERITIES.includes(raw.severity)) return { error: `severity must be one of ${SEVERITIES.join(', ')}` };
  if (!Number.isInteger(raw.line) || raw.line < 1) return { error: 'has no valid "line"' };
  if (raw.endLine !== undefined && !(Number.isInteger(raw.endLine) && raw.endLine >= raw.line)) {
    return { error: '"endLine" must not come before "line"' };
  }
  if (raw.outsideDiff !== undefined && typeof raw.outsideDiff !== 'boolean') {
    return { error: '"outsideDiff" must be true or false' };
  }

  if (raw.outsideDiff) {
    if (!isNonEmptyString(raw.causedBy) || !changes.has(raw.causedBy)) {
      return { error: 'outside-diff finding must set "causedBy" to a file from this review' };
    }
    const disk = readOutsideFileLines(context.rootDir, raw.file, context.config, Boolean(context.staged));
    if (disk.error) return { error: disk.error };
    const endLine = raw.endLine ?? raw.line;
    if (raw.line > disk.lines.length || endLine > disk.lines.length) {
      return { error: `${raw.file} line ${endLine} is past end of file (${disk.lines.length} lines)` };
    }
    return { snippet: snippetAt(disk.lines, raw.line - 1), outsideDiff: true };
  }

  const change = changes.get(raw.file);
  if (!change) return { error: `${raw.file} was not part of this review` };
  if (!isChangedLine(change, raw.line)) return { error: `${raw.file} line ${raw.line} is not part of the change` };
  const rowIndex = change.rows.findIndex((row) => row.line === raw.line);
  return { snippet: snippetAt(change.rows.map((row) => row.text), rowIndex), outsideDiff: false };
}

function toFinding(raw, validated) {
  return {
    file: raw.file,
    line: raw.line,
    endLine: raw.endLine ?? raw.line,
    severity: raw.severity,
    ruleId: isNonEmptyString(raw.rule) ? raw.rule : null,
    title: maskSecrets(raw.title),
    detail: maskSecrets(raw.detail),
    fix: maskSecrets(raw.fix),
    snippet: validated.snippet,
    outsideDiff: validated.outsideDiff,
    causedBy: validated.outsideDiff ? raw.causedBy : null,
    source: 'review',
  };
}

function parseMergeRisk(raw) {
  if (raw.mergeRisk === undefined || raw.mergeRisk === null) return null;
  if (!isPlainObject(raw.mergeRisk) || !isNonEmptyString(raw.mergeRisk.level) || !isNonEmptyString(raw.mergeRisk.reason)) {
    throw new Error(`findings.json: "mergeRisk" must be an object with "level" (${MERGE_RISK_LEVELS.join(', ')}) and "reason".`);
  }
  const level = raw.mergeRisk.level.trim().toUpperCase();
  if (!MERGE_RISK_LEVELS.includes(level)) {
    throw new Error(`findings.json: "mergeRisk.level" must be one of ${MERGE_RISK_LEVELS.join(', ')}.`);
  }
  return { level, reason: maskSecrets(raw.mergeRisk.reason) };
}

function parseOpenQuestions(raw) {
  if (raw.openQuestions === undefined) return [];
  if (!Array.isArray(raw.openQuestions)) {
    throw new Error('findings.json: "openQuestions" must be a list of text items.');
  }
  return raw.openQuestions.filter(isNonEmptyString).map((q) => maskSecrets(q));
}

export function validateReview(raw, changes, context = {}) {
  if (!isPlainObject(raw) || !isNonEmptyString(raw.summary) || !Array.isArray(raw.findings)) {
    throw new Error('findings.json must be an object with a "summary" text and a "findings" list.');
  }

  const mergeRisk = parseMergeRisk(raw);
  const openQuestions = parseOpenQuestions(raw);
  const findings = [];
  const rejected = [];
  for (const item of raw.findings) {
    const validated = validateFinding(item, changes, context);
    if (validated.error) rejected.push({ title: maskSecrets(String(item?.title ?? 'Untitled finding')), reason: validated.error });
    else findings.push(toFinding(item, validated));
  }

  const fileSummaries = new Map();
  for (const entry of Array.isArray(raw.files) ? raw.files : []) {
    if (isNonEmptyString(entry?.file) && isNonEmptyString(entry?.summary)) {
      fileSummaries.set(entry.file, maskSecrets(entry.summary));
    }
  }
  return { summary: maskSecrets(raw.summary), mergeRisk, openQuestions, fileSummaries, findings, rejected };
}
