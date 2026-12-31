function escapeRegex(text) {
  return text.replace(/[.+^${}()|[\]\\]/g, '\\$&');
}

function globToRegexSource(glob) {
  let source = '';
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i];
    if (ch === '*' && glob[i + 1] === '*') {
      const followedBySlash = glob[i + 2] === '/';
      source += followedBySlash ? '(?:.*/)?' : '.*';
      i += followedBySlash ? 2 : 1;
    } else if (ch === '*') {
      source += '[^/]*';
    } else if (ch === '?') {
      source += '[^/]';
    } else if (ch === '{') {
      const close = glob.indexOf('}', i + 1);
      const inner = close > i + 1 ? glob.slice(i + 1, close) : '';
      if (close !== -1 && inner.includes(',') && !inner.includes('{')) {
        const parts = inner.split(',').map((part) => globToRegexSource(part));
        source += `(?:${parts.join('|')})`;
        i = close;
      } else {
        source += '\\{';
      }
    } else {
      source += escapeRegex(ch);
    }
  }
  return source;
}

// Splits comma-separated globs without splitting commas inside {a,b} brace groups.
export function splitGlobList(raw) {
  const items = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === '{') depth++;
    else if (raw[i] === '}' && depth > 0) depth--;
    else if (raw[i] === ',' && depth === 0) {
      const part = raw.slice(start, i).trim();
      if (part) items.push(part);
      start = i + 1;
    }
  }
  const tail = raw.slice(start).trim();
  if (tail) items.push(tail);
  return items;
}

// Follows .gitignore conventions: a pattern without an inner slash matches at any depth, a match
// covers everything beneath it, and a trailing slash matches directories only. Pass directories
// as "path/".
export function createPathMatcher(pattern) {
  const dirOnly = pattern.endsWith('/');
  const cleaned = pattern.replace(/^\.?\/+/, '').replace(/\/+$/, '');
  const anchored = pattern.startsWith('/') || cleaned.includes('/');
  const prefix = anchored ? '^' : '(?:^|/)';
  const suffix = dirOnly ? '/.*$' : '(?:/.*)?$';
  const regex = new RegExp(`${prefix}${globToRegexSource(cleaned)}${suffix}`);
  return (relPosix) => regex.test(relPosix);
}
