import { makeFinding } from './finding.mjs';
import { stripQuotedStrings } from './codeText.mjs';

const NARRATION_RE = /^\s*(?:\/\/|#)\s*(?:import|define|initialize|set\s*up|create|configure|export|return|handle|helper\s+function\s+to|function\s+to|loop\s+through|check\s+if|get\s+the|update\s+the)\s+(\w.*)$/i;
const BANNER_RE = /^\s*(?:\/\/|#)\s*(?:={6,}|-{8,}|─{6,})/;
const COMMENT_LINE_RE = /^\s*(?:\/\/|#)\s*\w/;
const REASON_RE = /[:;—()\d]|\b(?:because|since|so|otherwise|when|where|unless|until|before|after|avoid|if|only|not|never|must|instead|without)\b/i;
const MAX_NARRATION_WORDS = 7;

function isNarration(lines, index) {
  const match = lines[index].match(NARRATION_RE);
  if (!match) return false;
  const subject = match[1];
  if (subject.split(/\s+/).length > MAX_NARRATION_WORDS || REASON_RE.test(subject)) return false;
  return !COMMENT_LINE_RE.test(lines[index + 1] ?? '');
}

export function checkFillerComment(relPath, lines, index, findings) {
  const line = lines[index];
  if (!BANNER_RE.test(line) && !isNarration(lines, index)) return;
  findings.push(makeFinding(
    'ai-filler-comment', 'anti-vibe', 'MEDIUM', relPath, index + 1,
    'Narrating comment or decorative banner divider', line,
    'Delete obvious narration; keep comments only for non-obvious intent.'
  ));
}

function isInAbstractMethod(lines, index) {
  let i = index;
  while (i >= 0 && !/^\s*(?:async\s+)?def\s/.test(lines[i])) i--;
  for (i--; i >= 0 && /^\s*@/.test(lines[i]); i--) {
    if (/@(?:\w+\.)?abstractmethod\b/.test(lines[i])) return true;
  }
  return false;
}

export function checkPlaceholders(relPath, lines, findings) {
  const commentStubRe = /^\s*(?:\/\/|#|\*)\s*(?:(?:TODO|FIXME)\s*[:\-]?\s*(?:implement|fix|replace|add\b)|\.\.\.\s*(?:rest of|existing code|remaining))/i;
  const codeStubRe = /\bthrow\s+new\s+Error\s*\(\s*['"`]Not implemented|\braise\s+NotImplementedError\b|\btodo!\s*\(\)/i;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const code = stripQuotedStrings(line);
    const hitComment = commentStubRe.test(line);
    const hitCode = (/\bthrow\s+new\s+Error\s*\(/.test(code) || /\braise\s+NotImplementedError\b|\btodo!\s*\(\)/.test(code)) &&
      codeStubRe.test(line);
    if (!hitComment && !hitCode) continue;
    if (/\bNotImplementedError\b/.test(code) && isInAbstractMethod(lines, i)) continue;
    findings.push(makeFinding(
      'placeholder-stub', 'anti-vibe', 'HIGH', relPath, i + 1,
      'Unfinished placeholder or stub left in code', line,
      'Complete the implementation or remove dead stub code.'
    ));
  }
}
