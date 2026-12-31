const PLACEHOLDER_VALUE_RE = /your[_-]|example|placeholder|changeme|dummy|fake|sample|test[_-]?key|xxxx|replace[_-]?me|\$\{|\{[^{}\s]*\}|%\(|<\w+>|%s/i;
const VISIBLE_PREFIX_LENGTH = 4;
const KEY_BEGIN_RE = /-----BEGIN[A-Z ]*PRIVATE KEY-----/;
const KEY_END_RE = /-----END[A-Z ]*PRIVATE KEY-----/;
const KEY_BODY_LINE_RE = /^[\s"'`+]*(?:[A-Za-z0-9+/=]{16,}|(?:Proc-Type|DEK-Info|Version|Comment):|$)/;

const SECRET_PATTERNS = [
  { label: 'AWS Access Key', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { label: 'Stripe Live Key', re: /\b(?:sk|pk|rk)_live_[0-9a-zA-Z]{20,}\b/ },
  { label: 'GitHub Token', re: /\b(?:gh[oprsu]_[0-9a-zA-Z]{30,}|github_pat_[0-9a-zA-Z_]{30,})\b/ },
  { label: 'GitLab Token', re: /\bglpat-[0-9a-zA-Z_-]{20,}/ },
  { label: 'Slack Token', re: /\bxox[abeoprs]-[0-9]+-[0-9a-zA-Z-]{20,}/ },
  { label: 'Slack Webhook', re: /\bhttps:\/\/hooks\.slack\.com\/services\/T[0-9A-Z]+\/B[0-9A-Z]+\/[0-9a-zA-Z]{20,}/ },
  { label: 'npm Token', re: /\bnpm_[0-9a-zA-Z]{36}\b/ },
  { label: 'Hugging Face Token', re: /\bhf_[0-9a-zA-Z]{30,}\b/ },
  { label: 'OpenAI / DeepSeek / Anthropic Key', re: /\bsk-(?:ant-|proj-)?[0-9a-zA-Z_-]{28,}\b/ },
  { label: 'Google API Key', re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { label: 'Private Key Header', re: /-----BEGIN[A-Z ]*PRIVATE KEY-----/ },
  { label: 'JWT Token', re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/ },
  {
    label: 'Database URL with Credentials',
    re: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^:\s/]+:[^@\s/]+@(?!localhost\b|127\.0\.0\.1\b)[^\s/'"`]+/i,
  },
].map(({ label, re }) => ({ label, re, globalRe: new RegExp(re.source, `${re.flags}g`) }));

export function findSecret(line) {
  for (const { label, globalRe } of SECRET_PATTERNS) {
    for (const [value] of line.matchAll(globalRe)) {
      if (!PLACEHOLDER_VALUE_RE.test(value)) return label;
    }
  }
  return null;
}

function maskKeyOnHeaderLine(line) {
  const begin = line.match(KEY_BEGIN_RE);
  const bodyStart = begin.index + begin[0].length;
  const rest = line.slice(bodyStart);
  const end = rest.match(KEY_END_RE);
  const bodyLength = end ? end.index : rest.match(/^[A-Za-z0-9+/=\\]*/)[0].length;
  return bodyLength > 0 ? `${line.slice(0, bodyStart)}[masked]${rest.slice(bodyLength)}` : line;
}

// Without an END marker only lines that look like key material are hidden, so code that merely
// mentions a key header stays reviewable.
function maskPrivateKeys(text) {
  let inKey = false;
  const lines = text.split('\n');
  return lines.map((line, i) => {
    if (KEY_BEGIN_RE.test(line)) {
      inKey = !KEY_END_RE.test(line);
      return maskKeyOnHeaderLine(line);
    }
    if (!inKey) return line;
    const isEnd = KEY_END_RE.test(line);
    const isLastBodyLine = KEY_END_RE.test(lines[i + 1] ?? '');
    inKey = !isEnd && (isLastBodyLine || KEY_BODY_LINE_RE.test(line));
    return isEnd || inKey ? '[masked]' : line;
  }).join('\n');
}

// Keeps the line count, so masked code still lines up with its line numbers.
export function maskSecrets(text) {
  let masked = maskPrivateKeys(text);
  for (const { globalRe } of SECRET_PATTERNS) {
    masked = masked.replace(globalRe, (value) =>
      value.startsWith('-----BEGIN') ? value : `${value.slice(0, VISIBLE_PREFIX_LENGTH)}****`);
  }
  return masked;
}
