import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { CONFIG_EXAMPLE, LEARN_EXAMPLE, REVIEW_EXAMPLE } from '../docs/review-data.js';
import { runCli } from '../src/cli.mjs';
import { loadConfig } from '../src/project/config.mjs';
import { collectChanges } from '../src/scanner/gitChanges.mjs';
import { makeRepo, makeTempDir, write } from './helpers.mjs';

async function run(cwd, ...args) {
  let stdout = '';
  await runCli(args, { cwd, stdout: { write: (s) => { stdout += s; } }, stderr: process.stderr });
  return stdout;
}

const toFiles = (files) => Object.fromEntries(Object.entries(files).map(([name, lines]) => [name, `${lines.join('\n')}\n`]));

test('website review example matches what clean-review really produces', async (t) => {
  const example = REVIEW_EXAMPLE;
  const dir = makeRepo(t, toFiles(example.before));
  for (const [name, content] of Object.entries(toFiles(example.after))) write(dir, name, content);

  const { changes } = collectChanges(dir, { diffRef: true });
  assert.deepEqual(changes.get(example.shownFile).rows.filter((r) => r.kind !== 'hunk'), example.diff);

  await run(dir, 'review');
  fs.writeFileSync(path.join(dir, '.clean-review/local/findings.json'), JSON.stringify(example.answer));
  const report = await run(dir, 'review', '--report');
  assert.ok(report.includes(`**Review effort:** ${example.effort}`));
  assert.ok(report.includes(example.fixPrompt));
  assert.ok(report.includes(`- ${example.answer.findings[1].title}: ${example.rejectedReason}`));
  for (const { file, lines } of example.walkthrough) assert.match(report, new RegExp(`\`${file}\` \\| \\w+ \\| \\${lines} \\|`));

  const result = JSON.parse(await run(dir, 'review', '--report', '--json'));
  assert.deepEqual(result.findings.map((f) => f.title), [example.answer.findings[0].title]);

  write(dir, example.skippedFile, '{}\n');
  write(dir, example.shownFile, `${example.before[example.shownFile].join('\n')}\n// fixed\n`);
  await run(dir, 'review');
  const packet = fs.readFileSync(path.join(dir, '.clean-review/local/packet.md'), 'utf8');
  for (const line of example.followUp) assert.ok(packet.includes(line), line);

  fs.writeFileSync(path.join(dir, '.clean-review/local/findings.json'), JSON.stringify({ ...example.answer, findings: [] }));
  const plainReport = (await run(dir, 'review', '--report')).replace(/\*\*|`/g, '');
  for (const line of example.coverage) assert.ok(plainReport.includes(line), line);
});

test('website settings and learning examples work', async (t) => {
  const dir = makeTempDir(t);
  write(dir, '.clean-review/config.json', CONFIG_EXAMPLE);
  assert.equal(loadConfig(dir).checks[0].id, 'no-moment');

  write(dir, LEARN_EXAMPLE.flaggedFile, LEARN_EXAMPLE.flaggedCode);
  await run(dir, ...LEARN_EXAMPLE.args);
  assert.ok((await run(dir, 'scan')).includes(LEARN_EXAMPLE.scanNote));

  const typed = LEARN_EXAMPLE.command.match(/"[^"]*"|\S+/g).slice(1).map((arg) => arg.replace(/^"|"$/g, ''));
  assert.deepEqual(typed, LEARN_EXAMPLE.args);
});
