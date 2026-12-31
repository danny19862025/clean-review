import path from 'node:path';
import { makeFinding } from './finding.mjs';
import { findSecret } from './secrets.mjs';
import { checkFillerComment, checkPlaceholders } from './commentRules.mjs';
import { checkJsBugs, checkPythonBugs, readParenthesised } from './bugRules.mjs';
import {
  classifyPyStringLines,
  computeJsBlockCommentMask,
  computeRustTestMask,
  extractComponentScript,
  isCommandLineScript,
  stripNonCode,
  stripQuotedStrings,
} from './codeText.mjs';
import {
  checkFileLength,
  checkOversizedJsFunctions,
  checkOversizedPyFunctions,
} from './sizeRules.mjs';

const JS_EXTS = new Set(['.js', '.mjs', '.cjs', '.jsx']);
const TS_EXTS = new Set(['.ts', '.tsx', '.mts', '.cts']);
const PY_EXTS = new Set(['.py']);
const COMPONENT_EXTS = new Set(['.vue', '.svelte']);
const DOC_OR_DATA_EXTS = new Set(['.md', '.mdx', '.txt', '.json', '.yaml', '.yml', '.toml', '.xml', '.html', '.css', '.scss', '.bak', '.orig']);

// Unicode counts the copyright and trademark signs as pictographs.
const EMOJI_RE = /(?![©®™])\p{Extended_Pictographic}/u;

// RegExp.prototype.exec shares its name with child_process.exec, so receivers named like a regex are skipped.
const JS_SHELL_CALL = String.raw`(?<!(?:\bre|Re|RE|[rR]eg[eE]xp?|REGEXP?|[pP]attern|PATTERN|/[a-z]*)\.)\bexec(?:Sync)?\s*\(\s*`;
const JS_SHELL_TEMPLATE_RE = new RegExp(`${JS_SHELL_CALL}\`[^\`]*\\$\\{`);
const JS_SHELL_CONCAT_RE = new RegExp(`${JS_SHELL_CALL}(["'])_?\\1\\s*\\+\\s*(?!["'\\s])`);

export function detectLanguage(relPath) {
  const ext = path.posix.extname(relPath).toLowerCase();
  if (TS_EXTS.has(ext)) return 'ts';
  if (JS_EXTS.has(ext)) return 'js';
  if (PY_EXTS.has(ext)) return 'python';
  if (COMPONENT_EXTS.has(ext)) return 'component';
  if (DOC_OR_DATA_EXTS.has(ext)) return 'doc';
  return 'generic';
}

function isExampleEnvFile(relPath) {
  const base = path.posix.basename(relPath).toLowerCase();
  return /^\.env\.(?:example|sample|template|dist)$/.test(base) || /\.example\./.test(base);
}

function checkSecrets(relPath, lines, isTest, findings) {
  if (isTest || isExampleEnvFile(relPath)) return;
  const testMask = relPath.endsWith('.rs') ? computeRustTestMask(lines) : [];

  for (let i = 0; i < lines.length; i++) {
    if (testMask[i]) continue;
    const label = findSecret(lines[i]);
    if (!label) continue;
    findings.push(makeFinding(
      'hardcoded-secret',
      'security',
      'CRITICAL',
      relPath,
      i + 1,
      `Potential hardcoded ${label} detected`,
      lines[i],
      'Move secret to environment variables and rotate the exposed credential.'
    ));
  }
}

// Returns the 1-based line of the closing brace, or 0 when the block is not an empty catch.
function findEmptyCatchEnd(lines, index, code) {
  if (/\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/.test(code)) return index + 1;
  if (!/\bcatch\s*(?:\([^)]*\))?\s*\{\s*$/.test(code)) return 0;
  for (let j = index + 1; j < Math.min(lines.length, index + 4); j++) {
    const t = lines[j].trim();
    if (t === '') continue;
    return t.startsWith('}') ? j + 1 : 0;
  }
  return 0;
}

function checkJsTsCodeSinks(relPath, lines, index, code, codeWithTpl, lang, meta, findings) {
  const line = lines[index];
  const lineNo = index + 1;

  if (/(?:^|[^\w.])(?:eval|new\s+Function)\s*\(/.test(code)) {
    findings.push(makeFinding(
      'unsafe-eval', 'security', 'CRITICAL', relPath, lineNo,
      'Dynamic code execution via eval() or new Function()', line,
      'Replace dynamic evaluation with safe parsing or explicit dispatch.'
    ));
  }
  if (JS_SHELL_TEMPLATE_RE.test(codeWithTpl) || JS_SHELL_CONCAT_RE.test(code)) {
    findings.push(makeFinding(
      'command-injection', 'security', 'CRITICAL', relPath, lineNo,
      'Shell command built from interpolated or joined text', line,
      'Use execFile/execFileSync or spawn with an explicit argument array.'
    ));
  }
  if (/process\.env\.[A-Z0-9_]*(?:SECRET|KEY|TOKEN|PASSWORD)[A-Z0-9_]*\s*(?:\|\||\?\?)\s*['"`][^'"`]+['"`]/.test(code)) {
    findings.push(makeFinding(
      'hardcoded-fallback-secret', 'security', 'HIGH', relPath, lineNo,
      'Hardcoded fallback secret when environment variable is unset', line,
      'Fail fast at startup if the required secret env var is missing.'
    ));
  }
  if (/\bdangerouslySetInnerHTML\s*=|\.innerHTML\s*\+?=(?!=)|\bdocument\.write\s*\(/.test(code)) {
    findings.push(makeFinding(
      'unsafe-dom-xss', 'security', 'HIGH', relPath, lineNo,
      'Unsafe raw HTML injection sink', line,
      'Render escaped text/JSX or sanitize HTML with a vetted sanitizer.'
    ));
  }
  const emptyCatchEnd = findEmptyCatchEnd(lines, index, code);
  if (emptyCatchEnd) {
    findings.push(makeFinding(
      'empty-catch', 'anti-vibe', 'HIGH', relPath, lineNo,
      'Empty catch block silently swallows errors', line,
      'Log, handle, or rethrow the error explicitly.',
      { endLine: emptyCatchEnd }
    ));
  }
  if (lang === 'ts' && /(?::\s*any\b|\bas\s+any\b)/.test(code)) {
    findings.push(makeFinding(
      'type-escape-hatch', 'anti-vibe', 'MEDIUM', relPath, lineNo,
      'TypeScript any escape hatch hides type errors', line,
      'Use unknown with narrowing or define an explicit interface/type.'
    ));
  }
  if (!meta.isTest && !meta.isCli && (/\bdebugger\s*;?/.test(code) || (!meta.printsOutput && /\bconsole\.log\s*\(/.test(code)))) {
    findings.push(makeFinding(
      'debug-leftover', 'anti-vibe', 'LOW', relPath, lineNo,
      'Debug statement left in source file', line,
      'Remove stray debugger/console.log or use structured logging.'
    ));
  }
}

function checkJsTsLine(relPath, lines, index, inBlockComment, lang, meta, findings) {
  const line = lines[index];
  const lineNo = index + 1;
  const trimmed = line.trim();
  const isComment = inBlockComment || trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*');

  if (!isComment) {
    const code = stripNonCode(line, lang, false);
    const codeWithTpl = stripNonCode(line, lang, true);
    checkJsTsCodeSinks(relPath, lines, index, code, codeWithTpl, lang, meta, findings);
    checkJsBugs(relPath, lines, index, code, findings);
  }

  if (lang === 'ts' && /\/\/\s*@ts-(?:ignore|nocheck)\b|\/\/\s*eslint-disable(?:-next-line)?\s*$/.test(line)) {
    findings.push(makeFinding(
      'type-escape-hatch', 'anti-vibe', 'MEDIUM', relPath, lineNo,
      'Blanket type-check or lint suppression', line,
      'Fix the underlying error or use @ts-expect-error with a concrete reason.'
    ));
  }

  checkFillerComment(relPath, lines, index, findings);

  if (!meta.isTest) {
    const isLogOrComment = isComment || /\b(?:console|logger)\.\w+\s*\(/.test(stripNonCode(line, lang, false));
    if (isLogOrComment && EMOJI_RE.test(line)) {
      findings.push(makeFinding(
        'emoji-in-code', 'anti-vibe', 'MEDIUM', relPath, lineNo,
        'Decorative emoji in source comment or log statement', line,
        'Use plain, clear text in comments and logs.'
      ));
    }
  }
}

// Returns the 1-based last line of a subprocess call that passes shell=True, or 0.
function findShellCallEnd(lines, index, code) {
  const callRe = /\bsubprocess\.\w+\s*\(/;
  if (!callRe.test(code)) return 0;
  const { text, endLine } = readParenthesised(lines, index, callRe);
  return /\bshell\s*=\s*True\b/.test(text) ? endLine : 0;
}

function checkPythonCodeSinks(relPath, lines, index, meta, findings) {
  const line = lines[index];
  const lineNo = index + 1;
  const code = stripNonCode(line, 'python', false);

  if (/(?<![\w.])(?<!\bdef\s+)(?:eval|exec)\s*\(/.test(code)) {
    findings.push(makeFinding(
      'unsafe-eval', 'security', 'CRITICAL', relPath, lineNo,
      'Dynamic Python code execution via eval() or exec()', line,
      'Replace with ast.literal_eval or explicit dispatch.'
    ));
  }
  const shellCallEnd = findShellCallEnd(lines, index, code);
  if (shellCallEnd || /\bos\.system\s*\(/.test(code)) {
    findings.push(makeFinding(
      'command-injection', 'security', 'CRITICAL', relPath, lineNo,
      'Shell execution vulnerable to command injection', line,
      'Use subprocess.run([...], shell=False) with an argument list.',
      { endLine: shellCallEnd || lineNo }
    ));
  }
  if (/os\.(?:getenv|environ\.get)\(\s*['"][A-Z0-9_]*(?:SECRET|KEY|TOKEN|PASSWORD)[A-Z0-9_]*['"]\s*,\s*['"][^'"]+['"]\s*\)/.test(line) &&
      /\bos\.(?:getenv|environ\.get)\(/.test(code)) {
    findings.push(makeFinding(
      'hardcoded-fallback-secret', 'security', 'HIGH', relPath, lineNo,
      'Hardcoded fallback secret in os.getenv/environ.get', line,
      'Read via os.environ[...] or raise if the secret is missing.'
    ));
  }
  const singlePass = /^\s*except\b.*:\s*pass\s*$/.test(code);
  const nextPass = /^\s*except\b.*:\s*$/.test(code) && /^\s+pass\s*(?:#.*)?$/.test(lines[index + 1] ?? '');
  if (singlePass || nextPass) {
    findings.push(makeFinding(
      'empty-catch', 'anti-vibe', 'HIGH', relPath, lineNo,
      'Silent except/pass block swallows exceptions', line,
      'Handle or log the exception explicitly.',
      { endLine: nextPass ? lineNo + 1 : lineNo }
    ));
  }
  const isBreakpoint = /\bbreakpoint\s*\(|\bpdb\.set_trace\s*\(/.test(code);
  const isStrayPrint = !meta.printsOutput && /^\s*print\s*\(/.test(code);
  if (!meta.isTest && !meta.isCli && (isBreakpoint || isStrayPrint)) {
    findings.push(makeFinding(
      'debug-leftover', 'anti-vibe', 'LOW', relPath, lineNo,
      'Debug statement left in Python module', line,
      'Remove breakpoint/print or use the logging module.'
    ));
  }
}

function checkPythonLine(relPath, lines, index, inDocstring, meta, findings) {
  const line = lines[index];
  const lineNo = index + 1;
  const isComment = inDocstring || line.trim().startsWith('#');

  if (!isComment) {
    checkPythonCodeSinks(relPath, lines, index, meta, findings);
    checkPythonBugs(relPath, lines, index, stripNonCode(line, 'python', false), findings);
  }

  checkFillerComment(relPath, lines, index, findings);

  if (!meta.isTest) {
    const isLogOrComment = isComment || /\b(?:print|logger\.\w+|logging\.\w+)\s*\(/.test(stripNonCode(line, 'python', false));
    if (isLogOrComment && EMOJI_RE.test(line)) {
      findings.push(makeFinding(
        'emoji-in-code', 'anti-vibe', 'MEDIUM', relPath, lineNo,
        'Decorative emoji in comment or log call', line,
        'Use plain, clear text in comments and logs.'
      ));
    }
  }
}

function checkPermissiveCors(relPath, lines, findings) {
  const corsTriggerRe = /\b(?:cors\s*\(|CORSMiddleware\b)/;
  const wildcardRe = /(?:origin|allow_origins)\s*[:=]\s*(?:\[\s*)?['"]\*['"]/;
  const credsRe = /(?:credentials|allow_credentials)\s*[:=]\s*(?:true|True)\b/;

  for (let i = 0; i < lines.length; i++) {
    if (!corsTriggerRe.test(stripQuotedStrings(lines[i]))) continue;
    const windowLines = lines.slice(i, i + 10);
    const wildcardAt = windowLines.findIndex((l) => wildcardRe.test(l));
    const credsAt = windowLines.findIndex((l) => credsRe.test(l));
    if (wildcardAt !== -1 && credsAt !== -1) {
      findings.push(makeFinding(
        'permissive-cors', 'security', 'HIGH', relPath, i + 1,
        'Wildcard CORS origin combined with credentials enabled', lines[i],
        'Restrict CORS origin to an explicit allowlist.',
        { endLine: i + 1 + Math.max(wildcardAt, credsAt) }
      ));
    }
  }
}

function checkGenericCommentsEmoji(relPath, lines, meta, findings) {
  if (meta.isTest) return;
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if ((trimmed.startsWith('//') || trimmed.startsWith('#')) && EMOJI_RE.test(trimmed)) {
      findings.push(makeFinding(
        'emoji-in-code', 'anti-vibe', 'MEDIUM', relPath, i + 1,
        'Decorative emoji in source comment', lines[i],
        'Use plain, clear text in comments.'
      ));
    }
  }
}

function checkCodeLines(relPath, lines, lang, fileMeta, findings) {
  const meta = { ...fileMeta, printsOutput: isCommandLineScript(lines, lang) };
  if (lang === 'js' || lang === 'ts') {
    const blockMask = computeJsBlockCommentMask(lines);
    for (let i = 0; i < lines.length; i++) {
      checkJsTsLine(relPath, lines, i, blockMask[i], lang, meta, findings);
    }
    checkPermissiveCors(relPath, lines, findings);
    checkOversizedJsFunctions(relPath, lines, blockMask, findings);
  } else if (lang === 'python') {
    const stringLines = classifyPyStringLines(lines);
    for (let i = 0; i < lines.length; i++) {
      const { isDocstring, startsInString } = stringLines[i];
      if (startsInString && !isDocstring) continue;
      checkPythonLine(relPath, lines, i, isDocstring, meta, findings);
    }
    checkPermissiveCors(relPath, lines, findings);
    checkOversizedPyFunctions(relPath, lines, stringLines, findings);
  } else {
    checkGenericCommentsEmoji(relPath, lines, meta, findings);
  }
}

export function runRulesOnFile(relPath, content, meta = {}) {
  const lang = detectLanguage(relPath);
  const lines = content.split(/\r?\n/);
  const findings = [];

  checkSecrets(relPath, lines, Boolean(meta.isTest), findings);
  if (lang === 'doc') return findings;

  checkPlaceholders(relPath, lines, findings);
  checkFileLength(relPath, lines, findings);

  if (lang === 'component') {
    const component = extractComponentScript(content);
    checkCodeLines(relPath, component.script.split(/\r?\n/), component.lang, meta, findings);
  } else {
    checkCodeLines(relPath, lines, lang, meta, findings);
  }
  return findings;
}
