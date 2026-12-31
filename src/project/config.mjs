import path from 'node:path';
import { createPathMatcher } from '../globs.mjs';
import { RULE_IDS } from '../scanner/ruleIds.mjs';
import { SEVERITIES } from '../scanner/severity.mjs';
import { PROJECT_DIR, isNonEmptyString, isPlainObject, readJsonFile } from './jsonFile.mjs';

const SETTINGS = ['ignore', 'rules', 'instructions', 'checks', 'guidelines'];
const matchAll = () => true;

function fail(message) {
  throw new Error(`${PROJECT_DIR}/config.json: ${message}`);
}

function readList(raw, name) {
  const list = raw[name] ?? [];
  if (!Array.isArray(list)) fail(`"${name}" must be a list.`);
  return list;
}

function requireStrings(entry, fields, label) {
  if (!isPlainObject(entry)) fail(`${label} must be an object.`);
  for (const field of fields) {
    if (!isNonEmptyString(entry[field])) fail(`${label} needs a "${field}" text value.`);
  }
}

function optionalMatcher(entry, label) {
  if (entry.path === undefined) return matchAll;
  if (!isNonEmptyString(entry.path)) fail(`${label} has an invalid "path".`);
  return createPathMatcher(entry.path);
}

function compileCheck(entry, index, seenIds) {
  const label = `check "${entry?.id ?? index + 1}"`;
  requireStrings(entry, ['id', 'pattern', 'severity', 'message'], label);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.id)) fail(`${label} needs an id like "no-moment".`);
  if (seenIds.has(entry.id)) fail(`${label} uses an id that is already used.`);
  if (!SEVERITIES.includes(entry.severity)) fail(`${label} severity must be one of ${SEVERITIES.join(', ')}.`);
  seenIds.add(entry.id);

  let regex;
  try {
    regex = new RegExp(entry.pattern);
  } catch (err) {
    fail(`${label} has an invalid pattern: ${err.message}`);
  }
  return {
    id: entry.id,
    regex,
    severity: entry.severity,
    message: entry.message,
    fix: entry.fix ?? 'Follow the project rule described above.',
    matches: optionalMatcher(entry, label),
  };
}

function readRuleOverrides(raw, knownIds) {
  const rules = raw.rules ?? {};
  if (!isPlainObject(rules)) fail('"rules" must be an object.');
  for (const [id, value] of Object.entries(rules)) {
    if (!knownIds.has(id)) fail(`unknown rule "${id}". Known rules: ${[...knownIds].join(', ')}.`);
    if (value !== 'off' && !SEVERITIES.includes(value)) {
      fail(`rule "${id}" must be "off" or one of ${SEVERITIES.join(', ')}.`);
    }
  }
  return new Map(Object.entries(rules));
}

export function loadConfig(rootDir) {
  const raw = readJsonFile(path.join(rootDir, PROJECT_DIR, 'config.json')) ?? {};
  if (!isPlainObject(raw)) fail('must contain a JSON object.');
  const unknown = Object.keys(raw).find((key) => !SETTINGS.includes(key));
  if (unknown) fail(`unknown setting "${unknown}". Available: ${SETTINGS.join(', ')}.`);

  const ignore = readList(raw, 'ignore');
  if (!ignore.every(isNonEmptyString)) fail('"ignore" must be a list of path patterns.');
  const ignoreMatchers = ignore.map(createPathMatcher);

  const ruleIds = new Set(RULE_IDS);
  const checks = readList(raw, 'checks').map((entry, i) => compileCheck(entry, i, ruleIds));
  const instructions = readList(raw, 'instructions').map((entry, i) => {
    const label = `instruction ${i + 1}`;
    requireStrings(entry, ['text'], label);
    return { path: entry.path ?? null, text: entry.text, matches: optionalMatcher(entry, label) };
  });

  if (raw.guidelines !== undefined && typeof raw.guidelines !== 'boolean') {
    fail('"guidelines" must be true or false.');
  }

  return {
    isIgnored: (relPath) => ignoreMatchers.some((matches) => matches(relPath)),
    ruleOverrides: readRuleOverrides(raw, ruleIds),
    ruleIds,
    instructions,
    checks,
    guidelines: raw.guidelines ?? true,
  };
}
