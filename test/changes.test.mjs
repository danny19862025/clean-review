import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scanProject } from '../src/scanner/scanEngine.mjs';
import { commitAll, git, makeRepo, makeTempDir, ruleLines, write } from './helpers.mjs';

const EMPTY_CATCH = 'export function a() { try { b(); } catch (e) {} }\n';

test('--diff reports only problems on changed lines', (t) => {
  const dir = makeRepo(t, { 'a.js': `${EMPTY_CATCH}export const n = 1;\n` });
  write(dir, 'a.js', `${EMPTY_CATCH}export const n = 1;\nexport const m = eval(n);\n`);
  assert.deepEqual(ruleLines(scanProject(dir, { diffRef: true })), ['a.js:3 unsafe-eval']);
});

test('--diff=ref ignores files changed only on the other branch and keeps uncommitted work', (t) => {
  const dir = makeRepo(t, { 'other.js': 'eval(z);\n' });
  git(dir, 'checkout', '-qb', 'feat');
  write(dir, 'f.js', 'eval(one);\n');
  commitAll(dir);
  git(dir, 'checkout', '-q', 'main');
  write(dir, 'other.js', 'eval(z);\neval(y);\n');
  commitAll(dir);
  git(dir, 'checkout', '-q', 'feat');
  write(dir, 'f.js', 'eval(one);\neval(two);\n');
  assert.deepEqual(ruleLines(scanProject(dir, { diffRef: 'main' })), ['f.js:1 unsafe-eval', 'f.js:2 unsafe-eval']);
});

test('--staged scans index content, not the working tree', (t) => {
  const dir = makeRepo(t, { 'a.js': 'export const x = 1;\n' });
  write(dir, 'a.js', 'export const x = eval(y);\n');
  write(dir, 'gone.js', 'eval(z);\n');
  git(dir, 'add', '.');
  write(dir, 'a.js', 'export const x = 2;\n');
  fs.unlinkSync(path.join(dir, 'gone.js'));
  assert.deepEqual(ruleLines(scanProject(dir, { staged: true })), ['a.js:1 unsafe-eval', 'gone.js:1 unsafe-eval']);
});

test('--staged works from a subdirectory', (t) => {
  const dir = makeRepo(t, { 'r.txt': 'x\n' });
  write(dir, 'pkg/a.js', 'eval(y);\n');
  git(dir, 'add', '.');
  assert.deepEqual(ruleLines(scanProject(path.join(dir, 'pkg'), { staged: true })), ['a.js:1 unsafe-eval']);
});

test('changed files with spaces and non-ASCII names are scanned', (t) => {
  const dir = makeRepo(t, { 'é a.js': 'export {};\n', 'z.js': 'export {};\n' });
  write(dir, 'é a.js', 'eval(x);\n');
  write(dir, 'ü.js', 'eval(x);\n');
  assert.deepEqual(
    ruleLines(scanProject(dir, { diffRef: true })).sort(),
    ['é a.js:1 unsafe-eval', 'ü.js:1 unsafe-eval'].sort()
  );
});

test('deleting the body of a catch reports the empty block', (t) => {
  const before = 'try {\n  a();\n} catch (e) {\n  report(e);\n}\nb();\n';
  const dir = makeRepo(t, { 'a.js': before });
  write(dir, 'a.js', before.replace('  report(e);\n', ''));
  assert.deepEqual(ruleLines(scanProject(dir, { diffRef: true })), ['a.js:3 empty-catch']);
});

test('a finding that spans lines is kept when only its later line changed', (t) => {
  const code = (flag) => `import subprocess\nsubprocess.run(\n    cmd,\n    shell=${flag},\n)\n`;
  const dir = makeRepo(t, { 'a.py': code('False') });
  write(dir, 'a.py', code('True'));
  assert.deepEqual(ruleLines(scanProject(dir, { diffRef: true })), ['a.py:2 command-injection']);
});

test('size findings appear only when the change crosses the limit', (t) => {
  const lines = (n) => Array.from({ length: n }, (_, i) => `export const v${i} = ${i};\n`).join('');
  const dir = makeRepo(t, { 'big.js': lines(500), 'grows.js': lines(440) });
  write(dir, 'big.js', lines(501));
  write(dir, 'grows.js', lines(470));
  assert.deepEqual(ruleLines(scanProject(dir, { diffRef: true })), ['grows.js:1 oversized-file']);
});

test('a ref that looks like an option is rejected', (t) => {
  const dir = makeRepo(t, { 'a.js': 'export {};\n' });
  assert.throws(() => scanProject(dir, { diffRef: '--output=stolen.txt' }), /invalid git ref/i);
  assert.equal(fs.existsSync(path.join(dir, 'stolen.txt')), false);
});

test('full scans honor negated and nested ignore rules in git repos', (t) => {
  const dir = makeRepo(t);
  write(dir, '.gitignore', 'gen-*.js\n!gen-keep.js\n**/tmp\n');
  write(dir, 'pkg/.gitignore', 'local.js\n');
  for (const name of ['gen-one.js', 'gen-keep.js', 'a/tmp/x.js', 'pkg/local.js']) write(dir, name, 'eval(x);\n');
  assert.deepEqual(ruleLines(scanProject(dir)), ['gen-keep.js:1 unsafe-eval']);
});

test('the .gitignore fallback outside git handles wildcards, globstar and negation', (t) => {
  const dir = makeTempDir(t);
  write(dir, '.gitignore', 'gen-*.js\n!gen-keep.js\n**/tmp\nlog?.js\ndocs/**/out.js\n/root.js\n');
  const ignored = ['gen-one.js', 'a/tmp/x.js', 'log1.js', 'docs/out.js', 'docs/a/b/out.js', 'root.js'];
  for (const name of [...ignored, 'gen-keep.js', 'sub/root.js']) write(dir, name, 'eval(x);\n');
  assert.deepEqual(ruleLines(scanProject(dir)), ['gen-keep.js:1 unsafe-eval', 'sub/root.js:1 unsafe-eval']);
});
