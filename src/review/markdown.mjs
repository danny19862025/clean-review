export function fence(text, lang = '') {
  const longestRun = Math.max(2, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
  const marker = '`'.repeat(longestRun + 1);
  return `${marker}${lang}\n${text}\n${marker}`;
}

export function oneLine(text) {
  return text.replace(/\s+/g, ' ').trim();
}

export function tableCell(text) {
  return oneLine(text).replace(/\|/g, '\\|');
}
