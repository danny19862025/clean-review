import { makeFinding } from './finding.mjs';
import { PROJECT_DIR } from '../project/jsonFile.mjs';

export function runCustomChecks(relPath, lines, checks) {
  // config.json contains every pattern, so it would match its own checks.
  if (relPath.startsWith(`${PROJECT_DIR}/`)) return [];

  const findings = [];
  for (const check of checks) {
    if (!check.matches(relPath)) continue;
    lines.forEach((line, i) => {
      if (!check.regex.test(line)) return;
      findings.push(makeFinding(check.id, 'project', check.severity, relPath, i + 1, check.message, line, check.fix));
    });
  }
  return findings;
}
