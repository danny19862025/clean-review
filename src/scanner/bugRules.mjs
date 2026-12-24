import { makeFinding } from './finding.mjs';
import { stripNonCode } from './codeText.mjs';

const CALL_WINDOW_LINES = 10;
const SQL_VERB = '(?:SELECT\\s|INSERT\\s+INTO|UPDATE\\s|DELETE\\s+FROM)';
const JS_SQL_CALL_RE = /\b(?:query|execute|raw|\$queryRawUnsafe|\$executeRawUnsafe)\s*(?:<[^()]*>\s*)?\(/;
const JS_SQL_TEMPLATE_RE = new RegExp(`^[^(]*\\(\\s*\`(\\s*${SQL_VERB}[^\`]*)\``, 'i');
const JS_SQL_CONCAT_RE = new RegExp(`^[^(]*\\(\\s*(["'])\\s*${SQL_VERB}(?:(?!\\1).)*\\1\\s*\\+`, 'i');
const PY_SQL_CALL_RE = /\.execute(?:many)?\s*\(/;
const PY_SQL_FSTRING_RE = new RegExp(`^[^(]*\\(\\s*f("""|'''|"|')(\\s*${SQL_VERB}(?:(?!\\1)[\\s\\S])*)\\1`, 'i');
const PY_SQL_FORMAT_RE = new RegExp(`^[^(]*\\(\\s*("""|'''|"|')\\s*${SQL_VERB}(?:(?!\\1)[\\s\\S])*\\1\\s*(?:%|\\+|\\.format\\()`, 'i');
// ruamel.yaml also exposes yaml.load(), where it is the normal and safe call.
const PYYAML_IMPORT_RE = /^\s*import\s+(?:[\w.]+\s*,\s*)*yaml\b(?!\.)/;
const PY_MUTABLE_DEFAULT_RE = /=\s*(?:\[\s*\]|\{\s*\}|(?:list|dict|set)\(\s*\))\s*(?:,|$)/;

// Table-name constants and generated "?" lists are how parameterised queries are normally built.
function hasUnsafeInterpolation(template) {
  const expressions = [...template.matchAll(/\$?\{([^}]*)\}/g)].map((m) => m[1].trim());
  return expressions.some((e) => !/^[A-Z][A-Z0-9_]*$/.test(e) && !/placeholder|['"]\?['"]/i.test(e));
}

function windowFrom(lines, index, column) {
  return [lines[index].slice(column), ...lines.slice(index + 1, index + CALL_WINDOW_LINES)].join('\n');
}

function lastLineOf(match, index) {
  return index + match[0].split('\n').length;
}

function reportSql(relPath, lines, index, endLine, findings) {
  findings.push(makeFinding(
    'sql-injection', 'security', 'HIGH', relPath, index + 1,
    'SQL statement built from interpolated values', lines[index],
    'Pass values as query parameters instead of building them into the SQL text.',
    { endLine }
  ));
}

function checkJsSql(relPath, lines, index, code, findings) {
  if (!JS_SQL_CALL_RE.test(code)) return;
  const call = lines[index].match(JS_SQL_CALL_RE);
  if (!call) return;
  const text = windowFrom(lines, index, call.index);
  const template = text.match(JS_SQL_TEMPLATE_RE);
  const unsafe = template && hasUnsafeInterpolation(template[1]) ? template : text.match(JS_SQL_CONCAT_RE);
  if (unsafe) reportSql(relPath, lines, index, lastLineOf(unsafe, index), findings);
}

export function checkJsBugs(relPath, lines, index, code, findings) {
  checkJsSql(relPath, lines, index, code, findings);

  if (/\.forEach\s*\(\s*async\b/.test(code)) {
    findings.push(makeFinding(
      'async-foreach', 'bug', 'MEDIUM', relPath, index + 1,
      'forEach does not wait for an async callback or handle its rejections', lines[index],
      'Use for...of with await, or await Promise.all(items.map(...)).'
    ));
  }
  const disablesTls = /\brejectUnauthorized\s*:\s*false\b/.test(code) ||
    (/\bNODE_TLS_REJECT_UNAUTHORIZED\s*=(?!=)/.test(code) && /=\s*['"]?0/.test(lines[index]));
  if (disablesTls) reportTls(relPath, lines, index, index + 1, findings);
}

function reportTls(relPath, lines, index, endLine, findings) {
  findings.push(makeFinding(
    'tls-verification-disabled', 'security', 'HIGH', relPath, index + 1,
    'TLS certificate verification is turned off', lines[index],
    'Keep verification on and trust the specific CA certificate you need.',
    { endLine }
  ));
}

// Returns the text between a call's or signature's parentheses, with strings and comments blanked.
export function readParenthesised(lines, index, openRe) {
  let depth = 0;
  let text = '';
  for (let i = index; i < Math.min(lines.length, index + CALL_WINDOW_LINES); i++) {
    let code = stripNonCode(lines[i], 'python');
    if (i === index) code = code.slice(code.search(openRe));
    for (const ch of code) {
      if (ch === ')' && --depth === 0) return { text, endLine: i + 1 };
      if (depth > 0) text += ch;
      if (ch === '(') depth++;
    }
  }
  return { text, endLine: Math.min(lines.length, index + CALL_WINDOW_LINES) };
}

function checkPySql(relPath, lines, index, code, findings) {
  const call = PY_SQL_CALL_RE.test(code) && lines[index].match(PY_SQL_CALL_RE);
  if (!call) return;
  const text = windowFrom(lines, index, call.index);
  const fString = text.match(PY_SQL_FSTRING_RE);
  const unsafe = fString && hasUnsafeInterpolation(fString[2]) ? fString : text.match(PY_SQL_FORMAT_RE);
  if (unsafe) reportSql(relPath, lines, index, lastLineOf(unsafe, index), findings);
}

export function checkPythonBugs(relPath, lines, index, code, findings) {
  checkPySql(relPath, lines, index, code, findings);

  const httpCallRe = /\b(?:requests|httpx|session|client)\.\w+\s*\(/;
  if (httpCallRe.test(code)) {
    const { text, endLine } = readParenthesised(lines, index, httpCallRe);
    if (/\bverify\s*=\s*False\b/.test(text)) reportTls(relPath, lines, index, endLine, findings);
  }
  if (/\bssl\._create_unverified_context\b/.test(code)) reportTls(relPath, lines, index, index + 1, findings);

  const yamlCallRe = /\byaml\.load\s*\(/;
  if (yamlCallRe.test(code) && lines.some((l) => PYYAML_IMPORT_RE.test(l))) {
    const { text, endLine } = readParenthesised(lines, index, yamlCallRe);
    if (!/\b(?:C?SafeLoader|C?BaseLoader)\b/.test(text)) {
      findings.push(makeFinding(
        'unsafe-yaml-load', 'security', 'HIGH', relPath, index + 1,
        'yaml.load can run code embedded in the document', lines[index],
        'Use yaml.safe_load, or pass Loader=yaml.SafeLoader.',
        { endLine }
      ));
    }
  }

  const defRe = /^\s*(?:async\s+)?def\s+\w+\s*\(/;
  if (defRe.test(code)) {
    const { text, endLine } = readParenthesised(lines, index, defRe);
    if (PY_MUTABLE_DEFAULT_RE.test(text)) {
      findings.push(makeFinding(
        'mutable-default-arg', 'bug', 'MEDIUM', relPath, index + 1,
        'Mutable default argument is shared between calls', lines[index],
        'Default to None and create the value inside the function.',
        { endLine }
      ));
    }
  }
}
