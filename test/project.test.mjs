import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/project/config.mjs';
import { addLearning, loadLearnings, removeLearning } from '../src/project/learnings.mjs';
import { RULE_IDS } from '../src/scanner/ruleIds.mjs';
import { scanProject } from '../src/scanner/scanEngine.mjs';
import { makeTempDir, ruleLines, write } from './helpers.mjs';

function projectWith(t, config, files = {}) {
  const dir = makeTempDir(t);
  write(dir, '.clean-review/config.json', JSON.stringify(config));
  for (const [name, content] of Object.entries(files)) write(dir, name, content);
  return dir;
}

test('config ignores paths, turns rules off and changes severity', (t) => {
  const dir = projectWith(
    t,
    { ignore: ['legacy/'], rules: { 'debug-leftover': 'off', 'type-escape-hatch': 'HIGH' } },
    { 'legacy/old.js': 'eval(x);\n', 'src/a.ts': 'console.log(1);\nexport const a: any = 1;\n' }
  );
  const scan = scanProject(dir);
  assert.deepEqual(ruleLines(scan), ['src/a.ts:2 type-escape-hatch']);
  assert.equal(scan.findings[0].severity, 'HIGH');
  assert.equal(scan.passed, false);
});

test('custom checks run on matching paths and respect inline suppression', (t) => {
  const check = { id: 'no-moment', pattern: "from 'moment'", path: 'src/**', severity: 'HIGH', message: 'Use date-fns' };
  const code = "import m from 'moment';\n// clean-review-ignore-next-line no-moment\nimport n from 'moment';\n";
  const dir = projectWith(t, { checks: [check] }, { 'src/a.js': code, 'lib/a.js': code });
  assert.deepEqual(ruleLines(scanProject(dir)), ['src/a.js:1 no-moment']);
});

test('a check without a path does not flag its own definition', (t) => {
  const check = { id: 'no-moment', pattern: 'moment', severity: 'HIGH', message: 'm' };
  const dir = projectWith(t, { checks: [check] }, { 'a.js': 'export {};\n' });
  assert.deepEqual(ruleLines(scanProject(dir)), []);
});

test('config mistakes are explained instead of ignored', (t) => {
  const check = { id: 'x-y', pattern: 'a', severity: 'LOW', message: 'm' };
  const cases = [
    [{ rule: {} }, /unknown setting "rule"/i],
    [{ rules: { 'debug-leftovr': 'off' } }, /unknown rule "debug-leftovr"/i],
    [{ rules: { 'debug-leftover': 'WARN' } }, /"debug-leftover" must be/i],
    [{ checks: [{ ...check, pattern: '(' }] }, /check "x-y".*pattern/i],
    [{ checks: [{ ...check, id: 'unsafe-eval' }] }, /already used/i],
    [{ checks: [{ ...check, message: undefined }] }, /message/i],
    [{ instructions: [{ path: 'src/**' }] }, /text/i],
    [{ ignore: 'src' }, /ignore.*list/i],
    [{ guidelines: 'yes' }, /guidelines.*true or false/i],
    [[], /object/i],
  ];
  for (const [config, expected] of cases) assert.throws(() => loadConfig(projectWith(t, config)), expected);

  const dir = makeTempDir(t);
  write(dir, '.clean-review/config.json', '{ nope');
  assert.throws(() => loadConfig(dir), /config\.json is not valid JSON/);
});

test('path globs support {a,b} brace expansion in config checks', (t) => {
  const check = { id: 'no-moment', pattern: "from 'moment'", path: 'src/**/*.{ts,tsx}', severity: 'HIGH', message: 'Use date-fns' };
  const code = "import m from 'moment';\n";
  const dir = projectWith(t, { checks: [check] }, { 'src/a.ts': code, 'src/ui/b.tsx': code, 'src/c.js': code });
  assert.deepEqual(ruleLines(scanProject(dir)), ['src/a.ts:1 no-moment', 'src/ui/b.tsx:1 no-moment']);
});

test('a learning mutes one rule in one place and the mute stays visible', (t) => {
  const dir = makeTempDir(t);
  write(dir, 'src/a.js', 'eval(one);\neval(two);\n');
  write(dir, 'lib/a.js', 'eval(one);\n');
  const learning = addLearning(dir, { rule: 'unsafe-eval', path: 'src/**', match: 'one', reason: 'Sandboxed input' });

  const scan = scanProject(dir);
  assert.deepEqual(ruleLines(scan), ['lib/a.js:1 unsafe-eval', 'src/a.js:2 unsafe-eval']);
  assert.deepEqual(scan.muted.map((m) => [m.file, m.line, m.learning]), [['src/a.js', 1, learning.id]]);

  assert.equal(addLearning(dir, { rule: 'unsafe-eval', path: 'src/**', match: 'one', reason: 'Sandboxed input' }).id, learning.id);
  assert.equal(loadLearnings(dir).length, 1);
  removeLearning(dir, learning.id);
  assert.equal(scanProject(dir).muted.length, 0);
  assert.throws(() => removeLearning(dir, learning.id), /no learning/i);
});

test('a learning needs a reason, and a rule needs a path', (t) => {
  const dir = makeTempDir(t);
  assert.throws(() => addLearning(dir, { rule: 'unsafe-eval', path: 'src/**' }), /reason/i);
  assert.throws(() => addLearning(dir, { rule: 'unsafe-eval', reason: 'ok' }), /path/i);
  assert.throws(() => addLearning(dir, { match: 'x', reason: 'ok' }), /match.*rule/i);
  assert.equal(addLearning(dir, { reason: 'We support Node 18' }).rule, undefined);
});

test('every rule the scanner can report is listed for config validation', () => {
  const dir = fileURLToPath(new URL('../src/scanner', import.meta.url));
  const source = fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
  const reported = new Set([...source.matchAll(/makeFinding\(\s*'([a-z-]+)'/g)].map((m) => m[1]));
  assert.deepEqual([...RULE_IDS].sort(), [...reported].sort());
});
