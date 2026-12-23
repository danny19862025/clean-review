const EFFORT_LIMITS = [20, 100, 300, 800];

export function lineTotals(change) {
  const edits = change.edits ?? [];
  return {
    added: edits.reduce((sum, edit) => sum + edit.added, 0),
    removed: edits.reduce((sum, edit) => sum + edit.removed, 0),
  };
}

export function describeEffort(changes) {
  let lines = 0;
  for (const change of changes.values()) {
    const { added, removed } = lineTotals(change);
    lines += added + removed;
  }
  const exceeded = EFFORT_LIMITS.filter((limit) => lines > limit).length;
  return `${exceeded + 1}/5 (${lines} changed lines in ${changes.size} file${changes.size === 1 ? '' : 's'})`;
}
