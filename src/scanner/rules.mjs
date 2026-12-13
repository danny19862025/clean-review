import path from 'node:path';
import {
  makeFinding,
  checkFileLength,
  checkOversizedJsFunctions,
  checkOversizedPyFunctions,
} from './sizeRules.mjs';

const JS_EXTS = new Set(['.js', '.mjs', '.cjs', '.jsx']);
const TS_EXTS = new Set(['.ts', '.tsx']);
const PY_EXTS = new Set(['.py']);
const DOC_OR_DATA_EXTS = new Set(['.md', '.mdx', '.txt', '.json', '.yaml', '.yml', '.toml', '.xml', '.html', '.css', '.scss']);

const PLACEHOLDER_VALUE_RE = /(?:your[_-]|example|placeholder|changeme|dummy|fake|sample|test[_-]?key|xxxx|replace[_-]?me)/i;

const SECRET_PATTERNS = [
  { label: 'AWS Access Key', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { label: 'Stripe Live Key', re: /\b(?:sk|pk|rk)_live_[0-9a-zA-Z]{20,}\b/ },
  { label: 'GitHub Token', re: /\b(?:ghp_[0-9a-zA-Z]{30,}|github_pat_[0-9a-zA-Z_]{30,}|gho_[0-9a-zA-Z]{30,})\b/ },
  { label: 'OpenAI / DeepSeek / Anthropic Key', re: /\bsk-(?:ant-|proj-)?[0-9a-zA-Z_-]{28,}\b/ },
  { label: 'Google API Key', re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { label: 'Private Key Header', re: /-----BEGIN\s+(?:RSA|EC|DSA|OPENSSH|PGP)?\s*PRIVATE KEY-----/ },
  { label: 'JWT Token', re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/ },
  { label: 'Database URL with Credentials', re: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^:\s/]+:[^@\s/]+@(?!localhost\b|127\.0\.0\.1\b|example\.com\b)/i },
];

const AI_FILLER_JS_RE = /^\s*\/\/\s*(?:(?:import|define|initialize|set\s*up|create|configure|export|return|handle|helper\s+function\s+to|function\s+to|loop\s+through|check\s+if|get\s+the|update\s+the)\s+\w+|={6,}|-{8,}|─{6,})/i;
const AI_FILLER_PY_RE = /^\s*#\s*(?:(?:import|define|initialize|set\s*up|create|configure|return|handle|helper\s+function\s+to|function\s+to|loop\s+through|check\s+if|get\s+the|update\s+the)\s+\w+|={6,}|-{8,}|─{6,})/i;
const EMOJI_RE = /\p{Extended_Pictographic}/u;

export function detectLanguage(relPath) {
  const ext = path.posix.extname(relPath).toLowerCase();
  if (TS_EXTS.has(ext)) return 'ts';
  if (JS_EXTS.has(ext)) return 'js';
  if (PY_EXTS.has(ext)) return 'python';
  if (DOC_OR_DATA_EXTS.has(ext)) return 'doc';
  return 'generic';
}

function isExampleEnvFile(relPath) {
  const base = path.posix.basename(relPath).toLowerCase();
  return /^\.env\.(?:example|sample|template|dist)$/.test(base) || /\.example\./.test(base);
}

// Replaces single/double-quoted string bodies with a single placeholder char so code-sink rules
// ignore messages or test fixtures while still seeing whether a fallback literal is non-empty.
function stripQuotedStrings(line) {
  return line.replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g, (m) => {
    const q = m[0];
    return m.length > 2 ? `${q}_${q}` : `${q}${q}`;
  });
}

function stripNonCode(line, lang, keepTemplate = false) {
  let out = stripQuotedStrings(line);
  if (!keepTemplate) {
    out = out.replace(/`(?:\\.|[^`\\])*`/g, (m) => (m.length > 2 ? '`_`' : '``'));
  }
  if (lang === 'python') {
    const hashIdx = out.indexOf('#');
    if (hashIdx !== -1) out = out.slice(0, hashIdx);
  } else {
    const slashIdx = out.indexOf('//');
    if (slashIdx !== -1) out = out.slice(0, slashIdx);
    out = out.replace(/\/\*[\s\S]*?\*\//g, '');
  }
  return out;
}

function computeJsBlockCommentMask(lines) {
  const mask = new Array(lines.length).fill(false);
  let inBlock = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (inBlock) {
      mask[i] = true;
      if (line.includes('*/')) inBlock = false;
      continue;
    }
    const code = stripQuotedStrings(line);
    const open = code.indexOf('/*');
    if (open !== -1 && code.indexOf('*/', open + 2) === -1) {
      if (code.slice(0, open).trim() === '') mask[i] = true;
      inBlock = true;
    }
  }
  return mask;
}

function computePyDocstringMask(lines) {
  const mask = new Array(lines.length).fill(false);
  let delimiter = null;
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (delimiter) {
      mask[i] = true;
      if (trimmed.includes(delimiter)) delimiter = null;
      continue;
    }
    const found = trimmed.startsWith('"""') ? '"""' : trimmed.startsWith("'''") ? "'''" : null;
    if (found) {
      mask[i] = true;
      const rest = trimmed.slice(3);
      if (!rest.includes(found)) delimiter = found;
    }
  }
  return mask;
}

function checkSecrets(relPath, lines, isTest, findings) {
  if (isTest || isExampleEnvFile(relPath)) return;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (PLACEHOLDER_VALUE_RE.test(line)) continue;
    for (const { label, re } of SECRET_PATTERNS) {
      if (re.test(line)) {
        findings.push(makeFinding(
          'hardcoded-secret',
          'security',
          'CRITICAL',
          relPath,
          i + 1,
          `Potential hardcoded ${label} detected`,
          line,
          'Move secret to environment variables and rotate the exposed credential.'
        ));
        break;
      }
    }
  }
}

function isMultilineEmptyCatch(lines, index, code) {
  if (!/\bcatch\s*(?:\([^)]*\))?\s*\{\s*$/.test(code)) return false;
  for (let j = index + 1; j < Math.min(lines.length, index + 4); j++) {
    const t = lines[j].trim();
    if (t === '') continue;
    return t === '}';
  }
  return false;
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
  if (/\b(?:exec|execSync)\s*\(\s*`[^`]*\$\{/.test(codeWithTpl)) {
    findings.push(makeFinding(
      'command-injection', 'security', 'CRITICAL', relPath, lineNo,
      'Shell command built with template string interpolation', line,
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
  if (/\bdangerouslySetInnerHTML\s*=|\.innerHTML\s*=(?!=)|\bdocument\.write\s*\(/.test(code)) {
    findings.push(makeFinding(
      'unsafe-dom-xss', 'security', 'HIGH', relPath, lineNo,
      'Unsafe raw HTML injection sink', line,
      'Render escaped text/JSX or sanitize HTML with a vetted sanitizer.'
    ));
  }
  if (/\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/.test(code) || isMultilineEmptyCatch(lines, index, code)) {
    findings.push(makeFinding(
      'empty-catch', 'anti-vibe', 'HIGH', relPath, lineNo,
      'Empty catch block silently swallows errors', line,
      'Log, handle, or rethrow the error explicitly.'
    ));
  }
  if (lang === 'ts' && /(?::\s*any\b|\bas\s+any\b)/.test(code)) {
    findings.push(makeFinding(
      'type-escape-hatch', 'anti-vibe', 'MEDIUM', relPath, lineNo,
      'TypeScript any escape hatch hides type errors', line,
      'Use unknown with narrowing or define an explicit interface/type.'
    ));
  }
  if (!meta.isTest && !meta.isCli && (/\bdebugger\s*;?/.test(code) || /\bconsole\.log\s*\(/.test(code))) {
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
  }

  if (lang === 'ts' && /\/\/\s*@ts-(?:ignore|nocheck)\b|\/\/\s*eslint-disable(?:-next-line)?\s*$/.test(line)) {
    findings.push(makeFinding(
      'type-escape-hatch', 'anti-vibe', 'MEDIUM', relPath, lineNo,
      'Blanket type-check or lint suppression', line,
      'Fix the underlying error or use @ts-expect-error with a concrete reason.'
    ));
  }

  if (AI_FILLER_JS_RE.test(line)) {
    findings.push(makeFinding(
      'ai-filler-comment', 'anti-vibe', 'MEDIUM', relPath, lineNo,
      'Narrating comment or decorative banner divider', line,
      'Delete obvious narration; keep comments only for non-obvious intent.'
    ));
  }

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

function hasMultilineShellTrue(lines, index, code) {
  if (!/\bsubprocess\.\w+\s*\(/.test(code)) return false;
  const windowText = lines
    .slice(index, Math.min(lines.length, index + 6))
    .map((l) => stripNonCode(l, 'python', false))
    .join(' ');
  return /\bshell\s*=\s*True\b/.test(windowText);
}

function checkPythonCodeSinks(relPath, lines, index, meta, findings) {
  const line = lines[index];
  const lineNo = index + 1;
  const code = stripNonCode(line, 'python', false);

  if (/(?:^|[^\w.])(?:eval|exec)\s*\(/.test(code)) {
    findings.push(makeFinding(
      'unsafe-eval', 'security', 'CRITICAL', relPath, lineNo,
      'Dynamic Python code execution via eval() or exec()', line,
      'Replace with ast.literal_eval or explicit dispatch.'
    ));
  }
  if (hasMultilineShellTrue(lines, index, code) || /\bos\.system\s*\(/.test(code)) {
    findings.push(makeFinding(
      'command-injection', 'security', 'CRITICAL', relPath, lineNo,
      'Shell execution vulnerable to command injection', line,
      'Use subprocess.run([...], shell=False) with an argument list.'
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
      'Handle or log the exception explicitly.'
    ));
  }
  if (!meta.isTest && !meta.isCli && /\bbreakpoint\s*\(|\bpdb\.set_trace\s*\(|^\s*print\s*\(/.test(code)) {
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
  }

  if (AI_FILLER_PY_RE.test(line)) {
    findings.push(makeFinding(
      'ai-filler-comment', 'anti-vibe', 'MEDIUM', relPath, lineNo,
      'Narrating comment or decorative banner divider', line,
      'Delete obvious narration; keep comments only for non-obvious intent.'
    ));
  }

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

function checkPlaceholders(relPath, lines, findings) {
  const commentStubRe = /^\s*(?:\/\/|#|\*)\s*(?:(?:TODO|FIXME)\s*[:\-]?\s*(?:implement|fix|replace|add\b)|\.\.\.\s*(?:rest of|existing code|remaining))/i;
  const codeStubRe = /\bthrow\s+new\s+Error\s*\(\s*['"`]Not implemented|\braise\s+NotImplementedError\b|\btodo!\s*\(\)/i;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const code = stripQuotedStrings(line);
    const hitComment = commentStubRe.test(line);
    const hitCode = (/\bthrow\s+new\s+Error\s*\(/.test(code) || /\braise\s+NotImplementedError\b|\btodo!\s*\(\)/.test(code)) &&
      codeStubRe.test(line);
    if (hitComment || hitCode) {
      findings.push(makeFinding(
        'placeholder-stub', 'anti-vibe', 'HIGH', relPath, i + 1,
        'Unfinished placeholder or stub left in code', line,
        'Complete the implementation or remove dead stub code.'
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
    const windowText = lines.slice(i, Math.min(lines.length, i + 10)).join('\n');
    if (wildcardRe.test(windowText) && credsRe.test(windowText)) {
      findings.push(makeFinding(
        'permissive-cors', 'security', 'HIGH', relPath, i + 1,
        'Wildcard CORS origin combined with credentials enabled', lines[i],
        'Restrict CORS origin to an explicit allowlist.'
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

export function runRulesOnFile(relPath, content, meta = {}) {
  const lang = detectLanguage(relPath);
  const lines = content.split(/\r?\n/);
  const findings = [];

  checkSecrets(relPath, lines, Boolean(meta.isTest), findings);
  if (lang === 'doc') return findings;

  checkPlaceholders(relPath, lines, findings);
  checkFileLength(relPath, lines, findings);

  if (lang === 'js' || lang === 'ts') {
    const blockMask = computeJsBlockCommentMask(lines);
    for (let i = 0; i < lines.length; i++) {
      checkJsTsLine(relPath, lines, i, blockMask[i], lang, meta, findings);
    }
    checkPermissiveCors(relPath, lines, findings);
    checkOversizedJsFunctions(relPath, lines, findings);
  } else if (lang === 'python') {
    const docMask = computePyDocstringMask(lines);
    for (let i = 0; i < lines.length; i++) {
      checkPythonLine(relPath, lines, i, docMask[i], meta, findings);
    }
    checkPermissiveCors(relPath, lines, findings);
    checkOversizedPyFunctions(relPath, lines, findings);
  } else {
    checkGenericCommentsEmoji(relPath, lines, meta, findings);
  }

  return findings;
}
