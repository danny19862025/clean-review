import { maskSecrets } from './secrets.mjs';

const MAX_SNIPPET_LENGTH = 140;

export function makeFinding(ruleId, category, severity, file, line, message, snippet, fixHint, extra = {}) {
  return {
    ruleId,
    category,
    severity,
    file,
    line,
    message,
    snippet: maskSecrets(snippet.trim()).slice(0, MAX_SNIPPET_LENGTH),
    fixHint,
    ...extra,
  };
}
