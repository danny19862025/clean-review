import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { installCleanReview, uninstallCleanReview } from '../src/installer/installer.mjs';
import { ALL_PLATFORM_IDS } from '../src/installer/platforms.mjs';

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

test('installs globally across all supported AI coding platforms with quoted CLI path', (t) => {
  const homeDir = makeTempDir();
  t.after(() => fs.rmSync(homeDir, { recursive: true, force: true }));

  const binPath = 'C:\\Temp Path\\clean-review\\bin\\clean-review.mjs';
  const res = installCleanReview({ homeDir, binPath, skipLink: true });
  assert.ok(res.installed.length >= 20);

  const expectedGlobalFiles = [
    path.join(homeDir, '.gemini', 'config', 'plugins', 'clean-review', 'plugin.json'),
    path.join(homeDir, '.gemini', 'config', 'plugins', 'clean-review', 'rules', 'AGENTS.md'),
    path.join(homeDir, '.gemini', 'config', 'plugins', 'clean-review', 'skills', 'clean-review', 'SKILL.md'),
    path.join(homeDir, '.claude', 'CLAUDE.md'),
    path.join(homeDir, '.claude', 'skills', 'clean-review', 'SKILL.md'),
    path.join(homeDir, '.claude', 'commands', 'review.md'),
    path.join(homeDir, '.codex', 'AGENTS.md'),
    path.join(homeDir, '.codex', 'skills', 'clean-review', 'SKILL.md'),
    path.join(homeDir, '.grok', 'GROK.md'),
    path.join(homeDir, '.grok', 'skills', 'clean-review', 'SKILL.md'),
    path.join(homeDir, '.grok', 'commands', 'review.md'),
    path.join(homeDir, '.gemini', 'GEMINI.md'),
    path.join(homeDir, '.gemini', 'skills', 'clean-review', 'SKILL.md'),
    path.join(homeDir, '.cursor', 'rules', 'clean-review.mdc'),
    path.join(homeDir, '.cursor', 'skills', 'clean-review', 'SKILL.md'),
    path.join(homeDir, '.codeium', 'windsurf', 'memories', 'global_rules.md'),
    path.join(homeDir, '.windsurf', 'skills', 'clean-review', 'SKILL.md'),
    path.join(homeDir, '.copilot', 'copilot-instructions.md'),
    path.join(homeDir, '.copilot', 'skills', 'clean-review', 'SKILL.md'),
    path.join(homeDir, '.config', 'opencode', 'AGENTS.md'),
    path.join(homeDir, '.config', 'opencode', 'skills', 'clean-review', 'SKILL.md'),
    path.join(homeDir, '.config', 'opencode', 'commands', 'review.md'),
    path.join(homeDir, 'Documents', 'Cline', 'Rules', 'clean-review.md'),
    path.join(homeDir, '.cline', 'skills', 'clean-review', 'SKILL.md'),
    path.join(homeDir, '.agents', 'skills', 'clean-review', 'SKILL.md'),
  ];

  for (const filePath of expectedGlobalFiles) {
    assert.ok(fs.existsSync(filePath), `Missing installed file: ${filePath}`);
  }

  for (const skillPath of [
    path.join(homeDir, '.codex', 'skills', 'clean-review', 'SKILL.md'),
    path.join(homeDir, '.grok', 'skills', 'clean-review', 'SKILL.md'),
    path.join(homeDir, '.gemini', 'skills', 'clean-review', 'SKILL.md'),
    path.join(homeDir, '.cursor', 'skills', 'clean-review', 'SKILL.md'),
    path.join(homeDir, '.agents', 'skills', 'clean-review', 'SKILL.md'),
  ]) {
    assert.ok(fs.readFileSync(skillPath, 'utf8').includes(`node "${binPath}"`));
  }

  const cursorRule = fs.readFileSync(path.join(homeDir, '.cursor', 'rules', 'clean-review.mdc'), 'utf8');
  assert.ok(cursorRule.includes('alwaysApply: true'));

  const uninstall = uninstallCleanReview({ homeDir });
  assert.ok(uninstall.removed.length >= 18);
  for (const filePath of expectedGlobalFiles) {
    assert.equal(fs.existsSync(filePath), false, `Expected removed file: ${filePath}`);
  }
});

test('preserves existing user content in CLAUDE.md, AGENTS.md, and GROK.md across re-install and uninstall', (t) => {
  const homeDir = makeTempDir();
  t.after(() => fs.rmSync(homeDir, { recursive: true, force: true }));

  const seededFiles = [
    path.join(homeDir, '.claude', 'CLAUDE.md'),
    path.join(homeDir, '.codex', 'AGENTS.md'),
    path.join(homeDir, '.grok', 'GROK.md'),
  ];
  const original = '# My Personal Rules\n\nAlways use tabs.\n';

  for (const filePath of seededFiles) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, original, 'utf8');
  }

  installCleanReview({
    homeDir,
    targets: ['claude', 'codex', 'grok'],
    binPath: '/opt/clean-review/bin/clean-review.mjs',
    skipLink: true,
  });
  installCleanReview({
    homeDir,
    targets: ['claude', 'codex', 'grok'],
    binPath: '/opt/clean-review/bin/clean-review.mjs',
    skipLink: true,
  });

  for (const filePath of seededFiles) {
    const afterInstall = fs.readFileSync(filePath, 'utf8');
    assert.ok(afterInstall.startsWith('# My Personal Rules'));
    assert.equal((afterInstall.match(/<!-- clean-review:start -->/g) ?? []).length, 1);
    assert.equal((afterInstall.match(/<!-- clean-review:end -->/g) ?? []).length, 1);
  }

  uninstallCleanReview({ homeDir, targets: ['claude', 'codex', 'grok'] });

  for (const filePath of seededFiles) {
    assert.equal(fs.readFileSync(filePath, 'utf8'), original);
  }
});

test('keeps content both above and below managed block byte-for-byte stable across re-installs', (t) => {
  const homeDir = makeTempDir();
  t.after(() => fs.rmSync(homeDir, { recursive: true, force: true }));

  const claudeDir = path.join(homeDir, '.claude');
  const claudeMdPath = path.join(claudeDir, 'CLAUDE.md');
  fs.mkdirSync(claudeDir, { recursive: true });
  const seeded = '# Top Rules\r\n\r\n<!-- clean-review:start -->\r\nold\r\n<!-- clean-review:end -->\r\n\r\n# Bottom Rules\r\nKeep exact spacing.\r\n';
  fs.writeFileSync(claudeMdPath, seeded, 'utf8');

  installCleanReview({ homeDir, targets: ['claude'], binPath: '/opt/cr/bin/clean-review.mjs', skipLink: true });
  const first = fs.readFileSync(claudeMdPath, 'utf8');
  installCleanReview({ homeDir, targets: ['claude'], binPath: '/opt/cr/bin/clean-review.mjs', skipLink: true });
  const second = fs.readFileSync(claudeMdPath, 'utf8');

  assert.equal(second, first);
  assert.ok(second.startsWith('# Top Rules\r\n\r\n<!-- clean-review:start -->'));
  assert.ok(second.endsWith('<!-- clean-review:end -->\r\n\r\n# Bottom Rules\r\nKeep exact spacing.\r\n'));
});

test('installs in --project mode for all platforms with portable clean-review invocation and clean uninstall', (t) => {
  const projectDir = makeTempDir();
  t.after(() => fs.rmSync(projectDir, { recursive: true, force: true }));

  const res = installCleanReview({ projectDir, targets: ALL_PLATFORM_IDS, skipLink: true });
  assert.ok(res.installed.length >= 20);

  const expectedProjectFiles = [
    path.join(projectDir, '.agents', 'plugins', 'clean-review', 'rules', 'AGENTS.md'),
    path.join(projectDir, '.agents', 'plugins', 'clean-review', 'skills', 'clean-review', 'SKILL.md'),
    path.join(projectDir, '.agents', 'skills', 'clean-review', 'SKILL.md'),
    path.join(projectDir, 'AGENTS.md'),
    path.join(projectDir, 'GEMINI.md'),
    path.join(projectDir, '.claude', 'CLAUDE.md'),
    path.join(projectDir, '.claude', 'skills', 'clean-review', 'SKILL.md'),
    path.join(projectDir, '.claude', 'commands', 'review.md'),
    path.join(projectDir, '.codex', 'skills', 'clean-review', 'SKILL.md'),
    path.join(projectDir, '.grok', 'GROK.md'),
    path.join(projectDir, '.grok', 'skills', 'clean-review', 'SKILL.md'),
    path.join(projectDir, '.grok', 'commands', 'review.md'),
    path.join(projectDir, '.gemini', 'skills', 'clean-review', 'SKILL.md'),
    path.join(projectDir, '.cursor', 'rules', 'clean-review.mdc'),
    path.join(projectDir, '.cursor', 'skills', 'clean-review', 'SKILL.md'),
    path.join(projectDir, '.windsurf', 'rules', 'clean-review.md'),
    path.join(projectDir, '.windsurf', 'workflows', 'review.md'),
    path.join(projectDir, '.windsurf', 'skills', 'clean-review', 'SKILL.md'),
    path.join(projectDir, '.github', 'copilot-instructions.md'),
    path.join(projectDir, '.github', 'instructions', 'clean-review.instructions.md'),
    path.join(projectDir, '.github', 'prompts', 'review.prompt.md'),
    path.join(projectDir, '.opencode', 'skills', 'clean-review', 'SKILL.md'),
    path.join(projectDir, '.opencode', 'commands', 'review.md'),
    path.join(projectDir, '.clinerules', 'clean-review.md'),
    path.join(projectDir, '.clinerules', 'workflows', 'review.md'),
    path.join(projectDir, '.roo', 'rules', 'clean-review.md'),
  ];

  for (const filePath of expectedProjectFiles) {
    assert.ok(fs.existsSync(filePath), `Missing project file: ${filePath}`);
  }

  const agentsMd = fs.readFileSync(path.join(projectDir, 'AGENTS.md'), 'utf8');
  assert.equal((agentsMd.match(/<!-- clean-review:start -->/g) ?? []).length, 1);

  for (const portableSkill of [
    path.join(projectDir, '.codex', 'skills', 'clean-review', 'SKILL.md'),
    path.join(projectDir, '.grok', 'commands', 'review.md'),
    path.join(projectDir, '.github', 'prompts', 'review.prompt.md'),
    path.join(projectDir, '.opencode', 'commands', 'review.md'),
  ]) {
    const text = fs.readFileSync(portableSkill, 'utf8');
    assert.ok(text.includes('clean-review check --strict'));
    assert.equal(text.includes('bin/clean-review.mjs'), false);
    assert.equal(text.includes('bin\\clean-review.mjs'), false);
  }

  uninstallCleanReview({ projectDir, targets: ALL_PLATFORM_IDS });
  for (const filePath of expectedProjectFiles) {
    assert.equal(fs.existsSync(filePath), false, `Expected removed project file: ${filePath}`);
  }
});

test('rejects unknown platform targets cleanly', () => {
  assert.throws(() => installCleanReview({ targets: ['nonexistent-agent'], skipLink: true }), /Unknown install target/);
});

test('the published skill matches the installer template', () => {
  const read = (...parts) => fs.readFileSync(path.join(REPO_ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(
    read('skills', 'clean-review', 'SKILL.md'),
    read('templates', 'skill-clean-review.md').replaceAll('{{CLI_CMD}}', 'clean-review')
  );
});
