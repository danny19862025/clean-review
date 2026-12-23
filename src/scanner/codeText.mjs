// Replaces single/double-quoted string bodies with a single placeholder char so code-sink rules
// ignore messages or test fixtures while still seeing whether a fallback literal is non-empty.
export function stripQuotedStrings(line) {
  return line.replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g, (m) => {
    const q = m[0];
    return m.length > 2 ? `${q}_${q}` : `${q}${q}`;
  });
}

export function stripNonCode(line, lang, keepTemplate = false) {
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

export function computeJsBlockCommentMask(lines) {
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

export function computePyDocstringMask(lines) {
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
