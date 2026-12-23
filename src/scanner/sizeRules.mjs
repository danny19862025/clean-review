import { makeFinding } from './finding.mjs';

const MAX_FILE_LINES = 450;
const MAX_FUNCTION_LINES = 90;

export function checkFileLength(relPath, lines, findings) {
  const lineCount = lines.at(-1) === '' ? lines.length - 1 : lines.length;
  if (lineCount > MAX_FILE_LINES) {
    findings.push(makeFinding(
      'oversized-file',
      'anti-vibe',
      'MEDIUM',
      relPath,
      1,
      `File has ${lineCount} lines (limit: ${MAX_FILE_LINES})`,
      relPath,
      'Split responsibilities across smaller modules.',
      { endLine: lineCount, size: { actual: lineCount, limit: MAX_FILE_LINES } }
    ));
  }
}

export function checkOversizedJsFunctions(relPath, lines, findings) {
  const fnStartRe = /^(?:\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\b|\s*(?:export\s+)?(?:const|let)\s+\w+\s*=\s*(?:async\s*)?\([^)]*\)\s*=>\s*\{)/;

  for (let i = 0; i < lines.length; i++) {
    if (!fnStartRe.test(lines[i])) continue;
    let depth = 0;
    let opened = false;
    let endLine = i;

    for (let j = i; j < lines.length; j++) {
      for (const ch of lines[j]) {
        if (ch === '{') {
          depth++;
          opened = true;
        } else if (ch === '}') {
          depth--;
        }
      }
      if (opened && depth <= 0) {
        endLine = j;
        break;
      }
    }

    const span = endLine - i + 1;
    if (opened && span > MAX_FUNCTION_LINES) {
      findings.push(makeFinding(
        'oversized-function',
        'anti-vibe',
        'MEDIUM',
        relPath,
        i + 1,
        `Function spans ${span} lines (limit: ${MAX_FUNCTION_LINES})`,
        lines[i],
        'Split into smaller, focused helper functions.',
        { endLine: endLine + 1, size: { actual: span, limit: MAX_FUNCTION_LINES } }
      ));
    }
  }
}

export function checkOversizedPyFunctions(relPath, lines, findings) {
  const defRe = /^(\s*)(?:async\s+)?def\s+\w+\s*\(/;

  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(defRe);
    if (!match) continue;
    const baseIndent = match[1].length;
    let endLine = i;

    for (let j = i + 1; j < lines.length; j++) {
      const trimmed = lines[j].trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const indent = lines[j].length - lines[j].trimStart().length;
      if (indent <= baseIndent) break;
      endLine = j;
    }

    const span = endLine - i + 1;
    if (span > MAX_FUNCTION_LINES) {
      findings.push(makeFinding(
        'oversized-function',
        'anti-vibe',
        'MEDIUM',
        relPath,
        i + 1,
        `Python function spans ${span} lines (limit: ${MAX_FUNCTION_LINES})`,
        lines[i],
        'Extract cohesive helper functions.',
        { endLine: endLine + 1, size: { actual: span, limit: MAX_FUNCTION_LINES } }
      ));
    }
  }
}
