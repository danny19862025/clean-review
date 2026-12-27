// Replaces single/double-quoted string bodies with a single placeholder char so code-sink rules
// ignore messages or test fixtures while still seeing whether a fallback literal is non-empty.
export function stripQuotedStrings(line) {
  return line.replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g, (m) => {
    const q = m[0];
    return m.length > 2 ? `${q}_${q}` : `${q}${q}`;
  });
}

export function stripStringsAndTemplates(line) {
  return stripQuotedStrings(line).replace(/`(?:\\.|[^`\\])*`/g, (m) => (m.length > 2 ? '`_`' : '``'));
}

export function stripNonCode(line, lang, keepTemplate = false) {
  let out = keepTemplate ? stripQuotedStrings(line) : stripStringsAndTemplates(line);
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

// A backslash before the slash means a regex such as /\/*$/, and "//" first means a line comment.
function opensJsBlockComment(line) {
  const code = stripStringsAndTemplates(line).replace(/(?<!\\)\/\*.*?\*\//g, '');
  const open = code.search(/(?<!\\)\/\*/);
  const lineComment = code.indexOf('//');
  if (open === -1 || (lineComment !== -1 && lineComment < open)) return null;
  return { startsLine: code.slice(0, open).trim() === '' };
}

export function computeJsBlockCommentMask(lines) {
  const mask = new Array(lines.length).fill(false);
  let inBlock = false;
  for (let i = 0; i < lines.length; i++) {
    if (inBlock) {
      mask[i] = true;
      if (lines[i].includes('*/')) inBlock = false;
      continue;
    }
    const opened = opensJsBlockComment(lines[i]);
    if (!opened) continue;
    mask[i] = opened.startsLine;
    inBlock = true;
  }
  return mask;
}

// Returns the position just after the closing quotes, or -1.
function endOfTripleQuote(line, from, delimiter) {
  for (let i = from; i < line.length; i++) {
    if (line[i] === '\\') i++;
    else if (line.startsWith(delimiter, i)) return i + delimiter.length;
  }
  return -1;
}

// Returns the triple-quoted string left open at the end of a line, or null.
function findOpenTripleQuote(line, from = 0) {
  const tokenRe = /#.*|[rbuf]{0,2}("""|''')|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/gi;
  tokenRe.lastIndex = from;
  let match;
  while ((match = tokenRe.exec(line))) {
    const delimiter = match[1];
    if (!delimiter) continue;
    const end = endOfTripleQuote(line, tokenRe.lastIndex, delimiter);
    if (end === -1) return { delimiter, isDocstring: line.slice(0, match.index).trim() === '' };
    tokenRe.lastIndex = end;
  }
  return null;
}

// Marks each line that is docstring text (`isDocstring`) or that starts inside any triple-quoted
// string (`startsInString`), so string data is not mistaken for code or for comments.
export function classifyPyStringLines(lines) {
  let open = null;
  return lines.map((line) => {
    if (open) {
      const { isDocstring, delimiter } = open;
      const end = endOfTripleQuote(line, 0, delimiter);
      if (end !== -1) open = findOpenTripleQuote(line, end);
      return { isDocstring, startsInString: true };
    }
    open = findOpenTripleQuote(line);
    const isDocstring = open ? open.isDocstring : /^\s*[rbuf]{0,2}(?:"""|''')/i.test(line);
    return { isDocstring, startsInString: false };
  });
}

// Blanks everything outside <script> blocks while keeping line numbers, so component files can be
// checked with the JS/TS rules.
export function extractComponentScript(content) {
  const blank = (text) => text.replace(/[^\n]/g, ' ');
  let script = '';
  let lang = 'js';
  let last = 0;
  for (const match of content.matchAll(/(<script\b[^>]*>)([\s\S]*?)<\/script>/gi)) {
    const bodyStart = match.index + match[1].length;
    script += blank(content.slice(last, bodyStart)) + match[2];
    last = bodyStart + match[2].length;
    if (/\blang\s*=\s*["']tsx?["']/i.test(match[1])) lang = 'ts';
  }
  return { script: script + blank(content.slice(last)), lang };
}

export function isCommandLineScript(lines, lang) {
  if (lines[0].startsWith('#!')) return true;
  if (lang !== 'python') return false;
  const stringLines = classifyPyStringLines(lines);
  return lines.some((line, i) => {
    if (stringLines[i].startsInString) return false;
    return /^if\s+__name__\s*==/.test(line) || /\bsys\.argv\b/.test(stripNonCode(line, 'python'));
  });
}

// Marks the lines of inline `#[cfg(test)] mod name { ... }` blocks. A block whose closing brace is
// not found at the indentation of `mod` stays unmarked, so it is still scanned.
export function computeRustTestMask(lines) {
  const mask = new Array(lines.length).fill(false);
  for (let i = 0; i < lines.length; i++) {
    if (!/^\s*#\[cfg\(test\)\]\s*$/.test(lines[i])) continue;
    let start = i + 1;
    while (/^\s*#\[.*\]\s*$/.test(lines[start] ?? '')) start++;
    const opened = (lines[start] ?? '').match(/^(\s*)(?:pub(?:\([^)]*\))?\s+)?mod\s+\w+\s*\{\s*$/);
    if (!opened) continue;
    const end = lines.findIndex((line, j) => j > start && line.trimEnd() === `${opened[1]}}`);
    if (end === -1) continue;
    mask.fill(true, i, end + 1);
    i = end;
  }
  return mask;
}
