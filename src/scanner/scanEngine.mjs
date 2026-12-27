import { collectFiles } from './fileCollector.mjs';
import { isFindingInChange } from './gitChanges.mjs';
import { runRulesOnFile } from './rules.mjs';
import { runCustomChecks } from './customChecks.mjs';
import { countBySeverity, passesGate } from './severity.mjs';
import { loadConfig } from '../project/config.mjs';
import { loadLearnings, splitMuted } from '../project/learnings.mjs';

const SEVERITY_WEIGHTS = {
  CRITICAL: 25,
  HIGH: 12,
  MEDIUM: 4,
  LOW: 1,
};

// Large projects collect many style findings; without a limit those alone bring the score to 0.
const MAX_STYLE_PENALTY = 40;

const FILE_IGNORE_RE = /(?:\/\/|#)\s*clean-review-ignore-file\b/;
const LINE_IGNORE_RE = /(?:\/\/|#)\s*clean-review-ignore-next-line(?:\s+([a-z0-9-]+(?:\s*,\s*[a-z0-9-]+)*))?/i;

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
  const rawFindings = [
    ...runRulesOnFile(relPath, content, meta),
    ...runCustomChecks(relPath, lines, meta.checks ?? []),
  ];
  return rawFindings.filter((finding) => !isSuppressed(finding, suppressions));
}

export function computeScore(findings) {
  let stylePenalty = 0;
  let problemPenalty = 0;
  for (const { category, severity } of findings) {
    if (category === 'anti-vibe') stylePenalty += SEVERITY_WEIGHTS[severity];
    else problemPenalty += SEVERITY_WEIGHTS[severity];
  }
  return Math.max(0, 100 - problemPenalty - Math.min(stylePenalty, MAX_STYLE_PENALTY));
}

function applyRuleOverrides(findings, overrides) {
  return findings
    .filter((f) => overrides.get(f.ruleId) !== 'off')
    .map((f) => (overrides.has(f.ruleId) ? { ...f, severity: overrides.get(f.ruleId) } : f));
}

export function analyzeProject(rootDir, options = {}) {
  const { diffRef = false, staged = false, strict = false } = options;
  const collected = collectFiles(rootDir, { diffRef, staged });
  const config = loadConfig(rootDir);
  const learnings = loadLearnings(rootDir);
  const files = collected.files.filter((entry) => !config.isIgnored(entry.relPath));

  const found = files.flatMap((entry) => {
    const meta = { isTest: entry.isTest, isCli: entry.isCli, checks: config.checks };
    return scanFileContent(entry.relPath, entry.content, meta)
      .filter((f) => !entry.change || isFindingInChange(f, entry.change));
  });
  const { kept: findings, muted } = splitMuted(applyRuleOverrides(found, config.ruleOverrides), learnings);
  const counts = countBySeverity(findings);

  const scan = {
    filesScanned: files.length,
    skippedBinary: collected.skippedBinary,
    score: computeScore(findings),
    counts,
    findings,
    muted,
    passed: passesGate(counts, strict),
  };
  return { scan, files, scope: collected.scope, config, learnings };
}

export function scanProject(rootDir, options = {}) {
  return analyzeProject(rootDir, options).scan;
}
