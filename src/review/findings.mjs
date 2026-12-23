import { SEVERITIES } from '../scanner/severity.mjs';
import { maskSecrets } from '../scanner/secrets.mjs';
import { isNonEmptyString, isPlainObject } from '../project/jsonFile.mjs';

const REQUIRED_TEXT = ['file', 'title', 'detail', 'fix'];

// Removed code has no line of its own, so the surviving lines on either side stand in for it.
function isChangedLine(change, line) {
  if (change.status === 'deleted') return true;
  return change.edits.some((edit) => {
    if (edit.added === 0) return line === edit.start || line === edit.start + 1;
    const margin = edit.removed > 0 ? 1 : 0;
    return line >= edit.start - margin && line <= edit.start + edit.added - 1 + margin;
  });
}

function findProblem(raw, changes) {
  if (!isPlainObject(raw)) return 'is not an object';
  const missing = REQUIRED_TEXT.find((field) => !isNonEmptyString(raw[field]));
  if (missing) return `has no "${missing}" text`;
  if (!SEVERITIES.includes(raw.severity)) return `severity must be one of ${SEVERITIES.join(', ')}`;
  if (!Number.isInteger(raw.line) || raw.line < 1) return 'has no valid "line"';
  if (raw.endLine !== undefined && !(Number.isInteger(raw.endLine) && raw.endLine >= raw.line)) {
    return '"endLine" must not come before "line"';
  }
  const change = changes.get(raw.file);
  if (!change) return `${raw.file} was not part of this review`;
  if (!isChangedLine(change, raw.line)) return `${raw.file} line ${raw.line} is not part of the change`;
  return null;
}

function snippetAt(change, line) {
  const text = change.rows.find((row) => row.line === line)?.text ?? '';
  return maskSecrets(text.trim());
}

function toFinding(raw, change) {
  return {
    file: raw.file,
    line: raw.line,
    endLine: raw.endLine ?? raw.line,
    severity: raw.severity,
    ruleId: isNonEmptyString(raw.rule) ? raw.rule : null,
    title: maskSecrets(raw.title),
    detail: maskSecrets(raw.detail),
    fix: maskSecrets(raw.fix),
    snippet: snippetAt(change, raw.line),
    source: 'review',
  };
}

export function validateReview(raw, changes) {
  if (!isPlainObject(raw) || !isNonEmptyString(raw.summary) || !Array.isArray(raw.findings)) {
    throw new Error('findings.json must be an object with a "summary" text and a "findings" list.');
  }

  const findings = [];
  const rejected = [];
  for (const item of raw.findings) {
    const problem = findProblem(item, changes);
    if (problem) rejected.push({ title: maskSecrets(String(item?.title ?? 'Untitled finding')), reason: problem });
    else findings.push(toFinding(item, changes.get(item.file)));
  }

  const fileSummaries = new Map();
  for (const entry of Array.isArray(raw.files) ? raw.files : []) {
    if (isNonEmptyString(entry?.file) && isNonEmptyString(entry?.summary)) {
      fileSummaries.set(entry.file, maskSecrets(entry.summary));
    }
  }
  return { summary: maskSecrets(raw.summary), fileSummaries, findings, rejected };
}
