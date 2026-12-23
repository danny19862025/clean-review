import { isExcludedPath } from '../scanner/fileCollector.mjs';

// The packet, the findings check and the report all use this split, so nothing can be reported on
// a file the reviewer never saw.
export function splitReviewScope({ files, scope, config }) {
  const readable = new Set(files.map((entry) => entry.relPath));
  const reviewed = new Map();
  const hidden = [];
  for (const [relPath, change] of scope.changes) {
    const shown = change.status === 'deleted'
      ? !isExcludedPath(relPath) && !config.isIgnored(relPath)
      : readable.has(relPath);
    if (shown) reviewed.set(relPath, change);
    else hidden.push(relPath);
  }
  return { reviewed, hidden };
}
