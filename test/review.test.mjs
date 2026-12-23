import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { runCli } from '../src/cli.mjs';
import { commitAll, git, makeRepo, write } from './helpers.mjs';

const BASE = 'export function get(id) {\n  requireLogin();\n  return load(id);\n}\n';
const CHANGED = 'export function get(id) {\n  return load(id).name;\n}\n';
const AWS = ['AKIA', 'QWERTYUIOPASDFGH'].join('');

async function run(cwd, ...args) {
  let stdout = '';
  let stderr = '';
  const code = await runCli(args, {
    cwd,
    stdout: { write: (s) => { stdout += s; } },
    stderr: { write: (s) => { stderr += s; } },
  });
  return { code, stdout, stderr };
}

const local = (dir, name) => path.join(dir, '.clean-review', 'local', name);
const answer = (dir, review) => fs.writeFileSync(local(dir, 'findings.json'), JSON.stringify(review));
const finding = (extra) => ({
  file: 'src/api/a.js', line: 2, severity: 'HIGH', title: 'Name read from a missing record',
  detail: 'load() returns null for unknown ids.', fix: 'Return null when the record is missing.', ...extra,
});

function changedRepo(t) {
  const dir = makeRepo(t, { 'src/api/a.js': BASE, 'old.js': 'export {};\n' });
  write(dir, 'src/api/a.js', CHANGED);
  return dir;
}

test('review writes a packet with the change, project rules and learnings only for touched paths', async (t) => {
  const dir = makeRepo(t, { 'src/api/a.js': BASE });
  write(dir, '.clean-review/config.json', JSON.stringify({
    instructions: [
      { path: 'src/api/**', text: 'Every route must check auth.' },
      { path: 'mobile/**', text: 'Irrelevant mobile rule.' },
    ],
  }));
  commitAll(dir);
  write(dir, 'src/api/a.js', CHANGED);
  assert.equal((await run(dir, 'learn', '--reason', 'We support Node 18')).code, 0);
  const res = await run(dir, 'review');
  assert.equal(res.code, 0, res.stderr);
  assert.match(res.stdout, /packet\.md/);

  const packet = fs.readFileSync(local(dir, 'packet.md'), 'utf8');
  assert.match(packet, /Every route must check auth/);
  assert.match(packet, /We support Node 18/);
  assert.equal(packet.includes('Irrelevant mobile rule'), false);
  assert.match(packet, /^ +2 \+ {3}return load\(id\)\.name;$/m);
  assert.match(packet, /^ +- {3}requireLogin\(\);$/m);
  assert.equal(git(dir, 'status', '--porcelain').includes('local'), false);
});

test('the packet masks secrets and code fences cannot break out', async (t) => {
  const dir = makeRepo(t, { 'r.txt': 'x\n' });
  write(dir, 'doc.md', '````\n# Injected heading\n````\n');
  write(dir, 'a.js', `const k = '${AWS}';\n`);
  await run(dir, 'review');
  const packet = fs.readFileSync(local(dir, 'packet.md'), 'utf8');
  assert.equal(packet.includes(AWS), false);
  assert.match(packet, /^`{5,}/m);
});

test('report keeps findings on changed lines and rejects the rest with a reason', async (t) => {
  const dir = changedRepo(t);
  await run(dir, 'review');
  answer(dir, {
    summary: 'Returns only the name.',
    files: [{ file: 'src/api/a.js', summary: 'Drops the login check.' }],
    findings: [
      finding(),
      finding({ line: 1, severity: 'CRITICAL', title: 'Login check removed' }),
      finding({ line: 4, title: 'Too far away' }),
      finding({ file: 'old.js', line: 1, title: 'Not in this change' }),
      finding({ severity: 'SCARY', title: 'Bad severity' }),
    ],
  });
  const res = await run(dir, 'review', '--report');
  assert.equal(res.code, 1);
  const report = fs.readFileSync(local(dir, 'report.md'), 'utf8');
  for (const text of ['Returns only the name.', 'Drops the login check.', 'Login check removed', 'Name read from', 'Fix prompt', 'Review effort']) {
    assert.ok(report.includes(text), `missing: ${text}`);
  }
  assert.ok(report.indexOf('Login check removed') < report.indexOf('Name read from'));
  assert.match(report, /3 .*rejected/i);
  for (const reason of [/Too far away.*line 4 is not part of the change/, /Not in this change.*was not part of this review/, /Bad severity.*severity/]) {
    assert.match(report, reason);
  }
});

test('report exits 0 without blocking findings and supports JSON', async (t) => {
  const dir = changedRepo(t);
  await run(dir, 'review');
  answer(dir, { summary: 'Fine.', files: [], findings: [finding({ severity: 'MEDIUM' })] });
  const res = await run(dir, 'review', '--report', '--json');
  assert.equal(res.code, 0);
  const data = JSON.parse(res.stdout);
  assert.equal(data.passed, true);
  assert.equal(data.findings.length, 1);
  assert.equal((await run(dir, 'review', '--report', '--strict')).code, 1);
});

test('report refuses when the code changed after the packet, but learnings may change', async (t) => {
  const dir = changedRepo(t);
  await run(dir, 'review');
  answer(dir, { summary: 's', files: [], findings: [finding({ rule: 'null-deref' })] });
  assert.equal((await run(dir, 'review', '--report')).code, 1);

  await run(dir, 'learn', '--rule', 'null-deref', '--path', 'src/api/**', '--reason', 'Ids are pre-checked');
  const muted = await run(dir, 'review', '--report');
  assert.equal(muted.code, 0, muted.stderr);
  assert.match(muted.stdout, /1 .*muted/i);

  write(dir, 'src/api/a.js', `// moved\n${CHANGED}`);
  const stale = await run(dir, 'review', '--report');
  assert.equal(stale.code, 1);
  assert.match(stale.stderr, /changed since/i);
});

test('a new packet clears old answers, and missing or malformed answers are explained', async (t) => {
  const dir = changedRepo(t);
  assert.match((await run(dir, 'review', '--report')).stderr, /run "clean-review review" first/i);
  await run(dir, 'review');
  answer(dir, { summary: 's', files: [], findings: [] });
  await run(dir, 'review');
  assert.match((await run(dir, 'review', '--report')).stderr, /findings\.json/);
  fs.writeFileSync(local(dir, 'findings.json'), '[]');
  assert.match((await run(dir, 'review', '--report')).stderr, /summary/);
});

test('review --diff=ref covers the branch, deleted files and says when there is nothing to do', async (t) => {
  const dir = makeRepo(t, { 'src/api/a.js': BASE, 'old.js': 'export {};\n' });
  assert.match((await run(dir, 'review')).stdout, /nothing to review.*--diff=/is);
  git(dir, 'checkout', '-qb', 'feat');
  fs.unlinkSync(path.join(dir, 'old.js'));
  commitAll(dir);
  await run(dir, 'review', '--diff=main');
  answer(dir, { summary: 's', files: [], findings: [finding({ file: 'old.js', line: 1, severity: 'LOW', title: 'Still imported' })] });
  const res = await run(dir, 'review', '--report');
  assert.equal(res.code, 0, res.stderr);
  assert.match(res.stdout, /Still imported/);
  assert.match(res.stdout, /changes since main/);
});

test('generated and ignored files are listed but do not count as reviewed', async (t) => {
  const big = '{}\n'.repeat(900);
  const dir = makeRepo(t, {
    'a.js': 'export {};\n', 'package-lock.json': 'x\n', 'yarn.lock': big, 'gen/x.js': 'x\n',
    '.clean-review/config.json': '{"ignore":["gen/"]}',
  });
  write(dir, 'a.js', 'export const a = 1;\n');
  write(dir, 'package-lock.json', big);
  write(dir, 'gen/x.js', 'y\n');
  fs.unlinkSync(path.join(dir, 'yarn.lock'));

  assert.match((await run(dir, 'review')).stdout, /effort 1\/5 \(2 changed lines in 1 file/);
  const packet = fs.readFileSync(local(dir, 'packet.md'), 'utf8');
  assert.ok(packet.length < 6000);
  answer(dir, { summary: 's', files: [], findings: [finding({ file: 'package-lock.json', line: 1, title: 'Unseen' })] });
  const res = await run(dir, 'review', '--report');
  assert.match(res.stdout, /Unseen.*was not part of this review/);
  assert.match(res.stdout, /Not reviewed[\s\S]*yarn\.lock/);
});

test('learn lists and removes entries and rejects bad input', async (t) => {
  const dir = makeRepo(t);
  assert.equal((await run(dir, 'learn', '--rule', 'unsafe-eval')).code, 1);
  const added = await run(dir, 'learn', '--rule', 'unsafe-eval', '--path', 'src/**', '--reason', 'Sandboxed');
  const id = added.stdout.match(/\b[0-9a-f]{8}\b/)[0];
  assert.match((await run(dir, 'learn', '--list')).stdout, /unsafe-eval.*Sandboxed/s);
  assert.equal((await run(dir, 'learn', '--remove', id)).code, 0);
  assert.match((await run(dir, 'learn', '--list')).stdout, /No learnings/);
});
