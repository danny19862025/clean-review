import test from 'node:test';
import assert from 'node:assert/strict';
import { REVEAL_PASSES } from '../docs/data.js';
import { computeScore, scanFileContent } from '../src/scanner/scanEngine.mjs';

for (const pass of REVEAL_PASSES) {
  test(`website demo "${pass.label}" matches the real scanner`, () => {
    const source = pass.lines.map((line) => line.text).join('\n');
    const findings = scanFileContent('src/auth/session.ts', source);

    const actual = findings.map((f) => `${f.line} ${f.ruleId} ${f.severity}`).sort();
    const shown = pass.findings.map((f) => `${f.line} ${f.rule} ${f.sev}`).sort();
    assert.deepEqual(shown, actual);

    const counts = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
    for (const finding of findings) counts[finding.severity]++;
    assert.equal(pass.score, computeScore(counts));
  });
}
