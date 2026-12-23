export const SEVERITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

export function countBySeverity(findings) {
  const counts = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
  for (const finding of findings) counts[finding.severity]++;
  return counts;
}

export function passesGate(counts, strict) {
  return counts.CRITICAL === 0 && counts.HIGH === 0 && (!strict || counts.MEDIUM === 0);
}
