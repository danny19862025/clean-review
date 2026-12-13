import fs from 'node:fs';
import { collectFiles } from './fileCollector.mjs';
import { runRulesOnFile } from './rules.mjs';

const SEVERITY_WEIGHTS = {
  CRITICAL: 25,
  HIGH: 12,
  MEDIUM: 4,
  LOW: 1,
};

const FILE_IGNORE_RE = /(?:\/\/|#)\s*clean-review-ignore-file\b/;
const LINE_IGNORE_RE = /(?:\/\/|#)\s*clean-review-ignore-next-line(?:\s+([a-z0-9,-]+))?/i;

function parseLineSuppressions(lines) {
  const suppressions = new Map();
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(LINE_IGNORE_RE);
    if (!match) continue;
    const targetLine = i + 2;
    const rawIds = match[1];
    if (!rawIds) {
      suppressions.set(targetLine, null);
    } else {
      const ids = new Set(rawIds.split(',').map((s) => s.trim()).filter(Boolean));
      suppressions.set(targetLine, ids);
    }
  }
  return suppressions;
}

function isSuppressed(finding, suppressions) {
  if (!suppressions.has(finding.line)) return false;
  const ids = suppressions.get(finding.line);
  if (ids === null) return true;
  return ids.has(finding.ruleId);
}

export function scanFileContent(relPath, content, meta = {}) {
  const lines = content.split(/\r?\n/);
  const head = lines.slice(0, 5).join('\n');
  if (FILE_IGNORE_RE.test(head)) return [];

  const suppressions = parseLineSuppressions(lines);
  const rawFindings = runRulesOnFile(relPath, content, meta);
  return rawFindings.filter((finding) => !isSuppressed(finding, suppressions));
}

export function computeScore(counts) {
  const penalty =
    counts.CRITICAL * SEVERITY_WEIGHTS.CRITICAL +
    counts.HIGH * SEVERITY_WEIGHTS.HIGH +
    counts.MEDIUM * SEVERITY_WEIGHTS.MEDIUM +
    counts.LOW * SEVERITY_WEIGHTS.LOW;
  return Math.max(0, 100 - penalty);
}

export function scanProject(rootDir, options = {}) {
  const { diffRef = false, staged = false, strict = false } = options;
  const { files, skippedBinary } = collectFiles(rootDir, { diffRef, staged });

  const findings = [];
  for (const entry of files) {
    const content = fs.readFileSync(entry.absPath, 'utf8');
    const fileFindings = scanFileContent(entry.relPath, content, {
      isTest: entry.isTest,
      isCli: entry.isCli,
    });
    findings.push(...fileFindings);
  }

  const counts = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
  for (const finding of findings) {
    counts[finding.severity]++;
  }

  const score = computeScore(counts);
  const passed = strict
    ? counts.CRITICAL === 0 && counts.HIGH === 0 && counts.MEDIUM === 0
    : counts.CRITICAL === 0 && counts.HIGH === 0;

  return {
    filesScanned: files.length,
    skippedBinary,
    score,
    counts,
    findings,
    passed,
  };
}
