import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { runCli } from '../src/cli.mjs';
import { makeRepo, write } from './helpers.mjs';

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
const readPacket = (dir) => fs.readFileSync(local(dir, 'packet.md'), 'utf8');
const answer = (dir, review) => fs.writeFileSync(local(dir, 'findings.json'), JSON.stringify(review));
const FINDING = {
  file: 'a.js', line: 1, severity: 'HIGH', rule: 'null-deref',
  title: 'Crashes on a missing user', detail: 'find() can return undefined.', fix: 'Check for undefined.',
};
const HEADING = /## Findings from the last review/;

async function reviewedRepo(t, findings = [FINDING]) {
  const dir = makeRepo(t, { 'a.js': 'export const a = 1;\n', 'b.js': 'export const b = 1;\n' });
  write(dir, 'a.js', 'export const a = find().name;\n');
  write(dir, 'b.js', 'export const b = 2;\n');
  await run(dir, 'review');
  assert.doesNotMatch(readPacket(dir), HEADING);
  answer(dir, { summary: 's', files: [{ file: 'a.js', summary: 'Reads the name.' }], findings });
  await run(dir, 'review', '--report');
  return dir;
}

test('a second review lists earlier findings and marks files that did not change since', async (t) => {
  const dir = await reviewedRepo(t);
  write(dir, 'a.js', 'export const a = find()?.name;\n');
  const res = await run(dir, 'review');
  assert.match(res.stdout, /1 finding\(s\) from the last review to re-check/);

  const packet = readPacket(dir);
  assert.match(packet, HEADING);
  assert.match(packet, /HIGH a\.js:1 `null-deref` Crashes on a missing user: find\(\) can return undefined\./);
  assert.match(packet, /### a\.js \(modified, \+1 -1\)/);
  assert.match(packet, /### b\.js \(modified, \+1 -1, unchanged since the last review\)/);
});

test('earlier findings survive a packet that was never reported, and clear once a clean report is written', async (t) => {
  const dir = await reviewedRepo(t);
  await run(dir, 'review');
  await run(dir, 'review');
  assert.match(readPacket(dir), HEADING);

  answer(dir, { summary: 'Fixed.', findings: [] });
  assert.equal((await run(dir, 'review', '--report')).code, 0);
  await run(dir, 'review');
  assert.doesNotMatch(readPacket(dir), HEADING);
});

test('earlier findings are left out for another scope, a file no longer in the change, or a muted rule', async (t) => {
  const dir = await reviewedRepo(t);
  await run(dir, 'learn', '--rule', 'null-deref', '--path', 'a.js', '--reason', 'Checked upstream');
  await run(dir, 'review');
  assert.doesNotMatch(readPacket(dir), HEADING);

  const other = await reviewedRepo(t);
  await run(other, 'review', '--diff=HEAD');
  assert.doesNotMatch(readPacket(other), HEADING);

  const reverted = await reviewedRepo(t);
  write(reverted, 'a.js', 'export const a = 1;\n');
  await run(reverted, 'review');
  assert.doesNotMatch(readPacket(reverted), HEADING);
});

test('an earlier outside-diff finding returns while the file that caused it is still in the change', async (t) => {
  const outside = { ...FINDING, file: 'c.js', outsideDiff: true, causedBy: 'a.js' };
  const dir = makeRepo(t, { 'a.js': 'export const a = 1;\n', 'c.js': 'use(a);\n' });
  write(dir, 'a.js', 'export const a = 2;\n');
  await run(dir, 'review');
  answer(dir, { summary: 's', findings: [outside] });
  await run(dir, 'review', '--report');
  await run(dir, 'review');
  assert.match(readPacket(dir), /HIGH c\.js:1 .*\(caused by a\.js\)/);
});

test('the report states which files were not described or not shown', async (t) => {
  const dir = makeRepo(t, { 'a.js': 'export const a = 1;\n', 'b.js': 'export const b = 1;\n' });
  write(dir, 'a.js', 'export const a = 2;\n');
  write(dir, 'b.js', 'export const b = 2;\n');
  write(dir, 'package-lock.json', '{}\n');
  await run(dir, 'review');
  answer(dir, { summary: 's', files: [{ file: 'a.js', summary: 'New value.' }], findings: [] });
  const data = JSON.parse((await run(dir, 'review', '--report', '--json')).stdout);
  assert.deepEqual(data.notDescribed, ['b.js']);
  assert.deepEqual(data.notReviewed, ['package-lock.json']);
  assert.match(fs.readFileSync(local(dir, 'report.md'), 'utf8'),
    /\*\*Coverage:\*\* 1 of 2 files described by the reviewer, 1 not reviewed/);
});

test('snippets never show the body of a private key', async (t) => {
  const body = 'MIIEvQIBADANBgkqhkiG9w0BAQEFAASC';
  const key = [['-----BEGIN', 'PRIVATE KEY-----'].join(' '), body, ['-----END', 'PRIVATE KEY-----'].join(' '), ''].join('\n');
  const dir = makeRepo(t, { 'old.pem': key, 'a.js': 'export const a = 1;\n' });
  write(dir, 'new.pem', key);
  write(dir, 'a.js', 'export const a = 2;\n');
  await run(dir, 'review');
  answer(dir, {
    summary: 's',
    findings: [
      { ...FINDING, file: 'new.pem', line: 2 },
      { ...FINDING, file: 'old.pem', line: 2, outsideDiff: true, causedBy: 'a.js' },
    ],
  });
  const res = await run(dir, 'review', '--report', '--json');
  assert.equal(JSON.parse(res.stdout).findings.filter((f) => f.source === 'review').length, 2);
  assert.equal(res.stdout.includes(body), false);
});

test('Cursor and Windsurf rules are discovered by scope', async (t) => {
  const rule = (front, text) => `---\n${front}\n---\n${text}\n`;
  const dir = makeRepo(t, {
    '.cursor/rules/src.mdc': rule('globs: src/**\nalwaysApply: false', 'Cursor source rule.'),
    '.cursor/rules/docs.mdc': rule('globs: docs/**\nalwaysApply: false', 'Cursor docs rule.'),
    '.cursor/rules/all.mdc': rule('description: x\nglobs:\nalwaysApply: true', 'Cursor global rule.'),
    '.cursor/rules/clean-review.mdc': rule('globs:\nalwaysApply: true', 'Own managed rule.'),
    '.windsurfrules': 'Windsurf rule.\n',
    'src/a.js': 'export const a = 1;\n',
  });
  write(dir, 'src/a.js', 'export const a = 2;\n');
  await run(dir, 'review');
  const packet = readPacket(dir);
  for (const text of ['Cursor source rule', 'Cursor global rule', 'Windsurf rule']) assert.ok(packet.includes(text), text);
  for (const text of ['Cursor docs rule', 'Own managed rule']) assert.equal(packet.includes(text), false, text);
});

test('guidelines that do not fit are named instead of dropped', async (t) => {
  const files = { 'src/a.js': 'export const a = 1;\n', 'src/AGENTS.md': 'Nested rule.\n' };
  for (const name of ['REVIEW.md', 'AGENTS.md', 'CLAUDE.md', 'GEMINI.md']) files[name] = 'x'.repeat(3990);
  for (let i = 10; i < 35; i++) files[`.claude/rules/r${i}.md`] = '---\npaths: other/**\n---\nNo.\n';
  files['.claude/rules/z.md'] = '---\npaths: src/**\n---\nLate rule.\n';
  const dir = makeRepo(t, files);
  write(dir, 'src/a.js', 'export const a = 2;\n');
  await run(dir, 'review');
  const packet = readPacket(dir);
  for (const file of ['src/AGENTS.md', '.claude/rules/z.md']) {
    assert.ok(packet.includes(`### \`${file}\``), file);
  }
  assert.match(packet, /Not shown here to save space\. Open the file and follow it\./);
  assert.equal(packet.includes('r10.md'), false);
});
