import fs from 'node:fs';
import path from 'node:path';
import { analyzeProject } from '../scanner/scanEngine.mjs';
import { listBranchCommits } from '../scanner/gitChanges.mjs';
import { countBySeverity, passesGate } from '../scanner/severity.mjs';
import { discoverGuidelines } from '../project/guidelines.mjs';
import { readJsonFile } from '../project/jsonFile.mjs';
import { splitMuted } from '../project/learnings.mjs';
import { describeEffort } from './effort.mjs';
import { validateReview } from './findings.mjs';
import { lastReviewFor, planFollowUp, summarizeReview } from './followUp.mjs';
import { buildPacket } from './packet.mjs';
import { renderReport } from './report.mjs';
import { splitReviewScope } from './reviewScope.mjs';
import { fingerprint, loadSession, readSession, saveSession, startSession, workspacePaths } from './workspace.mjs';

export function prepareReview(rootDir, flags, stdout) {
  const options = { diffRef: flags.diffRef || !flags.staged, staged: flags.staged };
  const analysis = analyzeProject(rootDir, options);
  const { label } = analysis.scope;
  const split = splitReviewScope(analysis);
  if (split.reviewed.size === 0) {
    const skipped = split.hidden.length > 0 ? ` (${split.hidden.length} binary, generated or ignored file(s) skipped)` : '';
    stdout.write(`Nothing to review: there are no ${label}${skipped}. To review a branch, use --diff=main.\n`);
    return 0;
  }

  const guidelines = discoverGuidelines(rootDir, [...split.reviewed.keys()], analysis.config);
  const commits = listBranchCommits(rootDir, options.diffRef);
  const last = lastReviewFor(readSession(rootDir), options);
  const followUp = planFollowUp(last, split.reviewed, analysis.learnings);
  const paths = startSession(rootDir, buildPacket({ ...analysis, guidelines, commits, followUp }, split), {
    ...options,
    fingerprint: fingerprint(split.reviewed),
    last,
  });
  const guidelineNote = guidelines.length > 0 ? `, ${guidelines.length} guideline file(s)` : '';
  stdout.write([
    `Review packet: ${paths.packet}`,
    `Scope: ${label}, effort ${describeEffort(split.reviewed)}, ${analysis.scan.findings.length} scan finding(s)${guidelineNote}`,
    ...(followUp.findings.length > 0 ? [`${followUp.findings.length} finding(s) from the last review to re-check`] : []),
    `Next: review the packet, write your answer to ${paths.findings},`,
    'then run "clean-review review --report" before changing any code.',
    '',
  ].join('\n'));
  return 0;
}

function fromScan(finding) {
  return {
    file: finding.file,
    line: finding.line,
    endLine: finding.endLine ?? finding.line,
    severity: finding.severity,
    ruleId: finding.ruleId,
    title: finding.message,
    detail: null,
    fix: finding.fixHint,
    snippet: finding.snippet,
    outsideDiff: false,
    causedBy: null,
    source: 'scan',
  };
}

export function reportReview(rootDir, flags, stdout) {
  const session = loadSession(rootDir);
  const { diffRef, staged, fingerprint: expected } = session;
  const paths = workspacePaths(rootDir);
  const raw = readJsonFile(paths.findings);
  if (raw === null) throw new Error(`No review answer found. Write it to ${path.relative(rootDir, paths.findings)} first.`);

  const analysis = analyzeProject(rootDir, { diffRef, staged });
  const { reviewed, hidden } = splitReviewScope(analysis);
  if (fingerprint(reviewed) !== expected) {
    throw new Error('The code changed since the review packet was written. Run "clean-review review" again.');
  }

  const review = validateReview(raw, reviewed, { rootDir, config: analysis.config, staged });
  const { kept, muted } = splitMuted(review.findings, analysis.learnings);
  const findings = [...analysis.scan.findings.map(fromScan), ...kept];
  const counts = countBySeverity(findings);
  const result = {
    passed: passesGate(counts, flags.strict),
    counts,
    summary: review.summary,
    mergeRisk: review.mergeRisk,
    openQuestions: review.openQuestions,
    findings,
    muted: [...analysis.scan.muted, ...muted],
    rejected: review.rejected,
    notDescribed: [...reviewed.keys()].filter((file) => !review.fileSummaries.has(file)),
    notReviewed: hidden,
  };

  const report = renderReport({
    ...result,
    label: analysis.scope.label,
    reviewed,
    fileSummaries: review.fileSummaries,
  });
  fs.writeFileSync(paths.report, report, 'utf8');
  saveSession(rootDir, { ...session, last: summarizeReview(kept, reviewed) });
  stdout.write(flags.json ? `${JSON.stringify(result, null, 2)}\n` : `${report}\nSaved to ${paths.report}\n`);
  return result.passed ? 0 : 1;
}
