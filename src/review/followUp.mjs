import { createHash } from 'node:crypto';
import { splitMuted } from '../project/learnings.mjs';

function hashChange({ status, rows }) {
  return createHash('sha256').update(JSON.stringify([status, rows])).digest('hex');
}

// What the next review needs to know about this one.
export function summarizeReview(findings, reviewed) {
  return {
    findings,
    files: Object.fromEntries([...reviewed].map(([relPath, change]) => [relPath, hashChange(change)])),
  };
}

export function lastReviewFor(session, { diffRef, staged }) {
  if (!session?.last || session.diffRef !== diffRef || session.staged !== staged) return null;
  return session.last;
}

export function planFollowUp(last, reviewed, learnings) {
  if (!last) return { findings: [], unchanged: new Set() };
  const inScope = last.findings.filter((f) => reviewed.has(f.causedBy ?? f.file));
  const unchanged = [...reviewed].filter(([relPath, change]) => last.files[relPath] === hashChange(change));
  return {
    findings: splitMuted(inScope, learnings).kept,
    unchanged: new Set(unchanged.map(([relPath]) => relPath)),
  };
}
