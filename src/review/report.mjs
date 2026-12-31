import { SEVERITIES } from '../scanner/severity.mjs';
import { describeEffort, lineTotals } from './effort.mjs';
import { fence, oneLine, tableCell } from './markdown.mjs';

function location(finding) {
  const end = finding.endLine > finding.line ? `-${finding.endLine}` : '';
  return `${finding.file}:${finding.line}${end}`;
}

function buildFixPrompt(finding) {
  return [
    `In ${location(finding)}: ${oneLine(finding.title)}`,
    finding.detail,
    `Suggested fix: ${finding.fix}`,
    'First confirm the problem exists in the current code. Keep the change minimal, add a test if behaviour changes, then run the project tests and clean-review check --strict on the same scope.',
  ].filter(Boolean).join('\n\n');
}

function formatBatchEntry(finding) {
  const extra = finding.causedBy ? ` (caused by ${finding.causedBy})` : '';
  const detail = finding.detail ? ` ${oneLine(finding.detail)}` : '';
  const title = oneLine(finding.title).replace(/\.$/, '');
  return `- [${finding.severity}] ${location(finding)}${extra}: ${title}.${detail} Fix: ${oneLine(finding.fix)}`;
}

function buildBatchFixPrompt(inlineFindings, outsideFindings) {
  const sections = [
    'Verify each finding against the current code. Fix only still-valid issues, skip the rest with a brief reason, keep changes minimal, and run the project tests plus clean-review check --strict on the same scope.',
  ];
  if (inlineFindings.length > 0) {
    sections.push(`Inline findings:\n${inlineFindings.map(formatBatchEntry).join('\n')}`);
  }
  if (outsideFindings.length > 0) {
    sections.push(`Outside diff range:\n${outsideFindings.map(formatBatchEntry).join('\n')}`);
  }
  return sections.join('\n\n');
}

function formatFinding(finding) {
  const causedBy = finding.causedBy ? `, caused by \`${finding.causedBy}\`` : '';
  return [
    `#### ${oneLine(finding.title)}`,
    `\`${location(finding)}\`${finding.ruleId ? ` (\`${finding.ruleId}\`)` : ''}, found by ${finding.source}${causedBy}`,
    ...(finding.snippet ? [fence(finding.snippet)] : []),
    ...(finding.detail ? [finding.detail] : []),
    `**Fix:** ${finding.fix}`,
    `<details>\n<summary>Fix prompt</summary>\n\n${fence(buildFixPrompt(finding), 'text')}\n\n</details>`,
  ].join('\n\n');
}

function groupBySeverity(findings) {
  return SEVERITIES
    .map((severity) => findings.filter((f) => f.severity === severity))
    .filter((group) => group.length > 0)
    .map((group) => `### ${group[0].severity}\n\n${group.map(formatFinding).join('\n\n')}`);
}

function formatWalkthrough(changes, fileSummaries) {
  const rows = [...changes.values()].map((change) => {
    const { added, removed } = lineTotals(change);
    const summary = fileSummaries.get(change.path) ?? 'Not described by the reviewer.';
    return `| \`${tableCell(change.path)}\` | ${change.status} | +${added} -${removed} | ${tableCell(summary)} |`;
  });
  return ['| File | Status | Lines | What changed |', '|---|---|---|---|', ...rows].join('\n');
}

function formatNotes({ muted, rejected, notReviewed }) {
  const notes = [];
  if (notReviewed.length > 0) {
    notes.push(`### Not reviewed\n\nBinary, generated, too large, or ignored:\n\n${notReviewed.map((file) => `- \`${file}\``).join('\n')}`);
  }
  if (muted.length > 0) {
    notes.push(`### ${muted.length} finding(s) muted by learnings\n\n${muted
      .map((m) => `- \`${m.file}:${m.line}\` \`${m.ruleId}\`: ${oneLine(m.reason)} (${m.learning})`).join('\n')}`);
  }
  if (rejected.length > 0) {
    notes.push(`### ${rejected.length} reviewer finding(s) rejected\n\n${rejected
      .map((r) => `- ${oneLine(r.title)}: ${oneLine(r.reason)}`).join('\n')}`);
  }
  return notes;
}

export function renderReport({
  label, reviewed, summary, mergeRisk = null, openQuestions = [],
  fileSummaries, findings, muted, rejected, notDescribed, notReviewed, counts, passed,
}) {
  const tally = SEVERITIES.map((severity) => `${counts[severity]} ${severity.toLowerCase()}`).join(', ');
  const inlineFindings = findings.filter((f) => !f.outsideDiff);
  const outsideFindings = findings.filter((f) => f.outsideDiff);
  const inlineGroups = groupBySeverity(inlineFindings);
  const outsideGroups = groupBySeverity(outsideFindings);

  const metaLines = [
    `**Result:** ${passed ? 'no blocking findings' : 'changes needed'} (${tally})`,
    `**Scope:** ${label}`,
    `**Review effort:** ${describeEffort(reviewed)}`,
    `**Coverage:** ${reviewed.size - notDescribed.length} of ${reviewed.size} files described by the reviewer, ${notReviewed.length} not reviewed`,
    ...(mergeRisk ? [`**Merge risk:** ${mergeRisk.level} — ${oneLine(mergeRisk.reason)}`] : []),
  ];

  const batchPrompt = findings.length > 0
    ? [`<details>\n<summary>Prompt for AI agents (all findings)</summary>\n\n${fence(buildBatchFixPrompt(inlineFindings, outsideFindings), 'text')}\n\n</details>`]
    : [];

  return `${[
    '# Clean Review',
    metaLines.join('  \n'),
    `## Summary\n\n${summary}`,
    `## Walkthrough\n\n${formatWalkthrough(reviewed, fileSummaries)}`,
    '## Findings',
    ...(inlineGroups.length > 0 ? inlineGroups : ['No findings on the changed lines.']),
    ...(outsideGroups.length > 0 ? ['## Outside diff range', ...outsideGroups] : []),
    ...batchPrompt,
    ...(openQuestions.length > 0
      ? [`## Open questions & residual risk\n\n${openQuestions.map((q) => `- ${oneLine(q)}`).join('\n')}`]
      : []),
    ...formatNotes({ muted, rejected, notReviewed }),
  ].join('\n\n')}\n`;
}
