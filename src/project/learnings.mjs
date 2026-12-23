import path from 'node:path';
import { createHash } from 'node:crypto';
import { createPathMatcher } from '../globs.mjs';
import { PROJECT_DIR, isNonEmptyString, isPlainObject, readJsonFile, writeJsonFile } from './jsonFile.mjs';

const ID_LENGTH = 8;

function learningsPath(rootDir) {
  return path.join(rootDir, PROJECT_DIR, 'learnings.json');
}

function assertValid(learning) {
  if (!isPlainObject(learning)) throw new Error('A learning must be an object.');
  if (!isNonEmptyString(learning.reason)) throw new Error('A learning needs a reason (--reason "why this is fine").');
  if (learning.rule && !isNonEmptyString(learning.path)) {
    throw new Error('A learning that mutes a rule needs a path (--path "src/**") so it does not mute it everywhere.');
  }
  if (learning.match && !learning.rule) throw new Error('--match only works together with --rule.');
}

function readStored(rootDir) {
  const stored = readJsonFile(learningsPath(rootDir)) ?? [];
  if (!Array.isArray(stored)) throw new Error(`${PROJECT_DIR}/learnings.json must contain a list.`);
  stored.forEach(assertValid);
  return stored;
}

export function loadLearnings(rootDir) {
  return readStored(rootDir).map((learning) => ({
    ...learning,
    matches: learning.path ? createPathMatcher(learning.path) : () => true,
  }));
}

export function addLearning(rootDir, { rule, path: pathPattern, match, reason }) {
  const fields = { rule, path: pathPattern, match, reason };
  assertValid(fields);
  // Ids come from the content, so two branches adding learnings never clash on a number.
  const id = createHash('sha256')
    .update(JSON.stringify([rule, pathPattern, match, reason]))
    .digest('hex')
    .slice(0, ID_LENGTH);
  const learning = JSON.parse(JSON.stringify({ id, ...fields }));

  const stored = readStored(rootDir);
  if (!stored.some((existing) => existing.id === id)) {
    writeJsonFile(learningsPath(rootDir), [...stored, learning]);
  }
  return learning;
}

export function removeLearning(rootDir, id) {
  const stored = readStored(rootDir);
  const remaining = stored.filter((learning) => learning.id !== id);
  if (remaining.length === stored.length) throw new Error(`There is no learning with id "${id}".`);
  writeJsonFile(learningsPath(rootDir), remaining);
}

export function splitMuted(findings, learnings) {
  const kept = [];
  const muted = [];
  for (const finding of findings) {
    const learning = learnings.find((l) =>
      l.rule && l.rule === finding.ruleId && l.matches(finding.file) &&
      (!l.match || finding.snippet.includes(l.match)));
    if (learning) muted.push({ ...finding, learning: learning.id, reason: learning.reason });
    else kept.push(finding);
  }
  return { kept, muted };
}
