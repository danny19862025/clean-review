import { makeFinding } from './finding.mjs';
import { stripStringsAndTemplates } from './codeText.mjs';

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

// Returns the 0-based line holding the function's closing brace, or -1. With `skipParams`, braces
// between the signature's parentheses are parameters, not the body.
function findJsFunctionEnd(lines, start, commentMask, skipParams) {
  let parens = 0;
  let depth = 0;
  let opened = false;

  for (let i = start; i < lines.length; i++) {
    if (commentMask[i] || lines[i].trim().startsWith('//')) continue;
    for (const ch of stripStringsAndTemplates(lines[i])) {
      if (!opened && ch === '(') parens++;
      else if (!opened && ch === ')') parens--;
      else if (ch === '{' && (opened || !skipParams || parens === 0)) {
        depth++;
        opened = true;
      } else if (ch === '}' && opened) {
        depth--;
      }
    }
    if (opened && depth <= 0) return i;
  }
  return -1;
}

export function checkOversizedJsFunctions(relPath, lines, commentMask, findings) {
  const fnStartRe = /^(?:\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\b|\s*(?:export\s+)?(?:const|let)\s+\w+\s*=\s*(?:async\s*)?\([^)]*\)\s*=>\s*\{)/;

  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(fnStartRe);
    if (!match) continue;
    const arrowBodyOpened = match[0].endsWith('{');
    const endLine = findJsFunctionEnd(lines, i, commentMask, !arrowBodyOpened);
    const span = endLine - i + 1;
    if (endLine !== -1 && span > MAX_FUNCTION_LINES) {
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

export function checkOversizedPyFunctions(relPath, lines, stringLines, findings) {
  const defRe = /^(\s*)(?:async\s+)?def\s+\w+\s*\(/;

  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(defRe);
    if (!match || stringLines[i].startsInString) continue;
    const baseIndent = match[1].length;
    let endLine = i;

    for (let j = i + 1; j < lines.length; j++) {
      const trimmed = lines[j].trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const indent = lines[j].length - lines[j].trimStart().length;
      const closesSignature = indent === baseIndent && /^[)\]}]/.test(trimmed);
      if (indent <= baseIndent && !closesSignature && !stringLines[j].startsInString) break;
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
