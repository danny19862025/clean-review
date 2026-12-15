import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN_PATH = path.join(REPO_ROOT, 'bin', 'clean-review.mjs');

function runBin(args, cwd = REPO_ROOT) {
  try {
    const stdout = execFileSync(process.execPath, [BIN_PATH, ...args], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, NO_COLOR: '1' },
    });
    return { status: 0, stdout, stderr: '' };
  } catch (err) {
    return {
      status: err.status ?? 1,
      stdout: err.stdout?.toString('utf8') ?? '',
      stderr: err.stderr?.toString('utf8') ?? '',
    };
  }
}

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'clean-review-cli-'));
}

test('--help prints usage and exits 0', () => {
  const res = runBin(['--help']);
  assert.equal(res.status, 0);
  assert.match(res.stdout, /clean-review/i);
  assert.match(res.stdout, /scan/);
  assert.match(res.stdout, /verify/);
  assert.match(res.stdout, /check/);
  assert.match(res.stdout, /install/);
});

test('scan returns valid JSON and exits 1 on HIGH/CRITICAL findings, 0 when clean', (t) => {
  const dir = makeTempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src/clean.js'), 'export function add(a, b) { return a + b; }\n');

  const okRes = runBin(['scan', dir, '--json']);
  assert.equal(okRes.status, 0);
  const okData = JSON.parse(okRes.stdout);
  assert.equal(okData.scan.passed, true);
  assert.equal(okData.scan.score, 100);

  fs.writeFileSync(path.join(dir, 'src/bad.js'), 'export const x = eval("1+1");\n');
  const failRes = runBin(['scan', dir, '--json']);
  assert.equal(failRes.status, 1);
  const failData = JSON.parse(failRes.stdout);
  assert.equal(failData.scan.passed, false);
  assert.ok(failData.scan.findings.some((f) => f.ruleId === 'unsafe-eval'));
});

test('scan --strict exits 1 on MEDIUM anti-vibe findings while default exits 0', (t) => {
  const dir = makeTempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src/smelly.ts'), 'export const val: any = 1;\n');

  const nonStrict = runBin(['scan', dir, '--json']);
  assert.equal(nonStrict.status, 0);

  const strict = runBin(['scan', dir, '--strict', '--json']);
  assert.equal(strict.status, 1);
  const data = JSON.parse(strict.stdout);
  assert.equal(data.scan.passed, false);
});

test('check combines scan and verify sections and enforces both gates', (t) => {
  const dir = makeTempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  fs.writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify({ name: 'mini', scripts: { test: 'node -e "process.exit(0)"' } })
  );
  fs.writeFileSync(path.join(dir, 'index.js'), 'export const ok = true;\n');

  const passRes = runBin(['check', dir, '--json']);
  assert.equal(passRes.status, 0);
  const passData = JSON.parse(passRes.stdout);
  assert.equal(passData.passed, true);
  assert.equal(passData.scan.passed, true);
  assert.equal(passData.verify.passed, true);

  fs.writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify({ name: 'mini', scripts: { test: 'node -e "process.exit(1)"' } })
  );
  const failRes = runBin(['check', dir, '--json']);
  assert.equal(failRes.status, 1);
  const failData = JSON.parse(failRes.stdout);
  assert.equal(failData.passed, false);
  assert.equal(failData.verify.passed, false);
});

test('scan --diff <non-git-dir> does not swallow dir as ref, and install/uninstall reject positional dir', (t) => {
  const nonGitDir = makeTempDir();
  t.after(() => fs.rmSync(nonGitDir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(nonGitDir, 'a.js'), 'export const a = 1;\n');

  const diffRes = runBin(['scan', '--diff', nonGitDir]);
  assert.equal(diffRes.status, 1);
  assert.match(diffRes.stderr, /not a git repository/i);

  const installRes = runBin(['install', nonGitDir]);
  assert.equal(installRes.status, 2);
  assert.match(installRes.stderr, /--project/);

  const uninstallRes = runBin(['uninstall', nonGitDir]);
  assert.equal(uninstallRes.status, 2);
  assert.match(uninstallRes.stderr, /--project/);
});

test('platforms command lists all 11 supported AI coding platforms and accepts platform flags', (t) => {
  const projectDir = makeTempDir();
  t.after(() => fs.rmSync(projectDir, { recursive: true, force: true }));

  const listRes = runBin(['platforms']);
  assert.equal(listRes.status, 0);
  for (const flag of ['--claude', '--antigravity', '--codex', '--grok', '--gemini', '--cursor', '--windsurf', '--copilot', '--opencode', '--cline', '--agents']) {
    assert.ok(listRes.stdout.includes(flag), `Expected platforms output to include ${flag}`);
  }

  const installRes = runBin(['install', '--codex', '--grok', '--project', projectDir, '--no-link']);
  assert.equal(installRes.status, 0);
  assert.ok(fs.existsSync(path.join(projectDir, 'AGENTS.md')));
  assert.ok(fs.existsSync(path.join(projectDir, '.codex', 'skills', 'clean-review', 'SKILL.md')));
  assert.ok(fs.existsSync(path.join(projectDir, '.grok', 'GROK.md')));
  assert.ok(fs.existsSync(path.join(projectDir, '.grok', 'skills', 'clean-review', 'SKILL.md')));
  assert.equal(fs.existsSync(path.join(projectDir, '.claude', 'CLAUDE.md')), false);
});

