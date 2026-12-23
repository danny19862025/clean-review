import { loadConfig } from './config.mjs';
import { addLearning, loadLearnings, removeLearning } from './learnings.mjs';

function listLearnings(rootDir, stdout) {
  const learnings = loadLearnings(rootDir);
  if (learnings.length === 0) {
    stdout.write('No learnings saved for this project.\n');
    return 0;
  }
  for (const { id, rule, path, match, reason } of learnings) {
    const target = rule ? `mutes ${rule} in ${path}` : `guidance for ${path ?? 'all files'}`;
    stdout.write(`${id}  ${target}${match ? ` on lines containing "${match}"` : ''}\n          ${reason}\n`);
  }
  return 0;
}

export function handleLearn(rootDir, flags, stdout) {
  if (flags.list) return listLearnings(rootDir, stdout);
  if (flags.remove) {
    removeLearning(rootDir, flags.remove);
    stdout.write(`Removed learning ${flags.remove}.\n`);
    return 0;
  }

  const learning = addLearning(rootDir, flags);
  stdout.write(`Saved learning ${learning.id} in .clean-review/learnings.json.\n`);
  if (learning.rule && !loadConfig(rootDir).ruleIds.has(learning.rule)) {
    stdout.write(`"${learning.rule}" is not a scan rule, so this only mutes agent findings that use it.\n`);
  }
  return 0;
}
