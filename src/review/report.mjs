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

function formatFinding(finding) {
  return [
    `#### ${oneLine(finding.title)}`,
    `\`${location(finding)}\`${finding.ruleId ? ` (\`${finding.ruleId}\`)` : ''}, found by ${finding.source}`,
    ...(finding.snippet ? [fence(finding.snippet)] : []),
    ...(finding.detail ? [finding.detail] : []),
    `**Fix:** ${finding.fix}`,
    `<details>\n<summary>Fix prompt</summary>\n\n${fence(buildFixPrompt(finding), 'text')}\n\n</details>`,
  ].join('\n\n');
}

function formatWalkthrough(changes, fileSummaries) {
  const rows = [...changes.values()].map((change) => {
    const { added, removed } = lineTotals(change);
    const summary = fileSummaries.get(change.path) ?? 'Not described by the reviewer.';
    return `| \`${tableCell(change.path)}\` | ${change.status} | +${added} -${removed} | ${tableCell(summary)} |`;
  });
  return ['| File | Status | Lines | What changed |', '|---|---|---|---|', ...rows].join('\n');
}

function formatNotes({ muted, rejected, hidden }) {
  const notes = [];
  if (hidden.length > 0) {
    notes.push(`### Not reviewed\n\nBinary, generated, too large, or ignored:\n\n${hidden.map((file) => `- \`${file}\``).join('\n')}`);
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

export function renderReport({ label, reviewed, hidden, summary, fileSummaries, findings, muted, rejected, counts, passed }) {
  const tally = SEVERITIES.map((severity) => `${counts[severity]} ${severity.toLowerCase()}`).join(', ');
  const groups = SEVERITIES
    .map((severity) => findings.filter((f) => f.severity === severity))
    .filter((group) => group.length > 0)
    .map((group) => `### ${group[0].severity}\n\n${group.map(formatFinding).join('\n\n')}`);

  return `${[
    '# Clean Review',
    `**Result:** ${passed ? 'no blocking findings' : 'changes needed'} (${tally})  \n` +
      `**Scope:** ${label}  \n**Review effort:** ${describeEffort(reviewed)}`,
    `## Summary\n\n${summary}`,
    `## Walkthrough\n\n${formatWalkthrough(reviewed, fileSummaries)}`,
    '## Findings',
    ...(groups.length > 0 ? groups : ['No findings on the changed lines.']),
    ...formatNotes({ muted, rejected, hidden }),
  ].join('\n\n')}\n`;
}
