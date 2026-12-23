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
    } else {
      source += ch.replace(/[.+^${}()|[\]\\]/, '\\$&');
    }
  }
  return source;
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
