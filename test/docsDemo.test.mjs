import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { REVEAL_PASSES, RULES_DATA } from '../docs/data.js';
import { RULE_IDS } from '../src/scanner/ruleIds.mjs';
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

test('website and README list every scan rule', () => {
  assert.deepEqual(RULES_DATA.map((r) => r.id).sort(), [...RULE_IDS].sort());
  const readme = fs.readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  for (const id of RULE_IDS) assert.ok(readme.includes(`| \`${id}\` |`), `README is missing ${id}`);
});
