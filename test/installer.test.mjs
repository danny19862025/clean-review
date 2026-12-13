import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { installCleanReview, uninstallCleanReview } from '../src/installer/installer.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeTempDir(prefix = 'clean-review-inst-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('rules-human-code.md stays strictly under 3000 bytes', () => {
  const rulesPath = path.join(REPO_ROOT, 'templates', 'rules-human-code.md');
  const content = fs.readFileSync(rulesPath, 'utf8');
  assert.ok(Buffer.byteLength(content, 'utf8') < 3000);
  assert.ok(content.trim().length > 100);
});

test('installs globally for both Antigravity and Claude Code with quoted absolute CLI path', (t) => {
  const homeDir = makeTempDir();
  t.after(() => fs.rmSync(homeDir, { recursive: true, force: true }));

  const binPath = 'C:\\Temp Path\\clean-review\\bin\\clean-review.mjs';
  const res = installCleanReview({ homeDir, binPath, skipLink: true });
  assert.ok(res.installed.length >= 6);

  const agyPlugin = path.join(homeDir, '.gemini', 'config', 'plugins', 'clean-review');
  const pluginJson = JSON.parse(fs.readFileSync(path.join(agyPlugin, 'plugin.json'), 'utf8'));
  assert.equal(pluginJson.name, 'clean-review');
  assert.ok(fs.existsSync(path.join(agyPlugin, 'rules', 'AGENTS.md')));

  const agySkill = fs.readFileSync(path.join(agyPlugin, 'skills', 'clean-review', 'SKILL.md'), 'utf8');
  assert.ok(agySkill.includes(`node "${binPath}"`));

  const claudeMd = fs.readFileSync(path.join(homeDir, '.claude', 'CLAUDE.md'), 'utf8');
  assert.ok(claudeMd.includes('<!-- clean-review:start -->'));
  assert.ok(claudeMd.includes('<!-- clean-review:end -->'));

  const claudeSkill = fs.readFileSync(
    path.join(homeDir, '.claude', 'skills', 'clean-review', 'SKILL.md'),
    'utf8'
  );
  assert.ok(claudeSkill.includes(`node "${binPath}"`));

  const claudeCmd = fs.readFileSync(path.join(homeDir, '.claude', 'commands', 'review.md'), 'utf8');
  assert.ok(claudeCmd.includes(`node "${binPath}"`));
});

test('preserves existing user content in CLAUDE.md across re-install and uninstall', (t) => {
  const homeDir = makeTempDir();
  t.after(() => fs.rmSync(homeDir, { recursive: true, force: true }));

  const claudeDir = path.join(homeDir, '.claude');
  const claudeMdPath = path.join(claudeDir, 'CLAUDE.md');
  fs.mkdirSync(claudeDir, { recursive: true });
  const original = '# My Personal Rules\n\nAlways use tabs.\n';
  fs.writeFileSync(claudeMdPath, original, 'utf8');

  installCleanReview({ homeDir, binPath: '/opt/clean-review/bin/clean-review.mjs', skipLink: true });
  installCleanReview({ homeDir, binPath: '/opt/clean-review/bin/clean-review.mjs', skipLink: true });

  const afterInstall = fs.readFileSync(claudeMdPath, 'utf8');
  assert.ok(afterInstall.startsWith('# My Personal Rules'));
  assert.equal((afterInstall.match(/<!-- clean-review:start -->/g) ?? []).length, 1);
  assert.equal((afterInstall.match(/<!-- clean-review:end -->/g) ?? []).length, 1);

  uninstallCleanReview({ homeDir });

  assert.equal(fs.readFileSync(claudeMdPath, 'utf8'), original);
  assert.equal(fs.existsSync(path.join(homeDir, '.gemini', 'config', 'plugins', 'clean-review')), false);
  assert.equal(fs.existsSync(path.join(claudeDir, 'skills', 'clean-review')), false);
  assert.equal(fs.existsSync(path.join(claudeDir, 'commands', 'review.md')), false);
});

test('keeps content both above and below managed block byte-for-byte stable across re-installs', (t) => {
  const homeDir = makeTempDir();
  t.after(() => fs.rmSync(homeDir, { recursive: true, force: true }));

  const claudeDir = path.join(homeDir, '.claude');
  const claudeMdPath = path.join(claudeDir, 'CLAUDE.md');
  fs.mkdirSync(claudeDir, { recursive: true });
  const seeded = '# Top Rules\r\n\r\n<!-- clean-review:start -->\r\nold\r\n<!-- clean-review:end -->\r\n\r\n# Bottom Rules\r\nKeep exact spacing.\r\n';
  fs.writeFileSync(claudeMdPath, seeded, 'utf8');

  installCleanReview({ homeDir, binPath: '/opt/cr/bin/clean-review.mjs', skipLink: true });
  const first = fs.readFileSync(claudeMdPath, 'utf8');
  installCleanReview({ homeDir, binPath: '/opt/cr/bin/clean-review.mjs', skipLink: true });
  const second = fs.readFileSync(claudeMdPath, 'utf8');

  assert.equal(second, first);
  assert.ok(second.startsWith('# Top Rules\r\n\r\n<!-- clean-review:start -->'));
  assert.ok(second.endsWith('<!-- clean-review:end -->\r\n\r\n# Bottom Rules\r\nKeep exact spacing.\r\n'));
});


test('installs in --project mode with portable clean-review invocation and full parity', (t) => {
  const projectDir = makeTempDir();
  t.after(() => fs.rmSync(projectDir, { recursive: true, force: true }));

  installCleanReview({ projectDir, skipLink: true });

  const agySkill = fs.readFileSync(
    path.join(projectDir, '.agents', 'plugins', 'clean-review', 'skills', 'clean-review', 'SKILL.md'),
    'utf8'
  );
  const claudeSkill = fs.readFileSync(
    path.join(projectDir, '.claude', 'skills', 'clean-review', 'SKILL.md'),
    'utf8'
  );
  const claudeCmd = fs.readFileSync(
    path.join(projectDir, '.claude', 'commands', 'review.md'),
    'utf8'
  );

  assert.ok(fs.existsSync(path.join(projectDir, '.agents', 'plugins', 'clean-review', 'rules', 'AGENTS.md')));
  assert.ok(fs.existsSync(path.join(projectDir, '.claude', 'CLAUDE.md')));
  for (const text of [agySkill, claudeSkill, claudeCmd]) {
    assert.ok(text.includes('clean-review check --strict'));
    assert.equal(text.includes('bin/clean-review.mjs'), false);
    assert.equal(text.includes('bin\\clean-review.mjs'), false);
  }
});
