import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { detectChecks } from '../src/verifier/stackDetector.mjs';
import { runVerification } from '../src/verifier/verifyRunner.mjs';

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'clean-review-ver-'));
}

test('detects Node/TS scripts and appends non-watch flags for vitest and jest', (t) => {
  const vitestDir = makeTempDir();
  const jestDir = makeTempDir();
  const tscDir = makeTempDir();
  t.after(() => {
    fs.rmSync(vitestDir, { recursive: true, force: true });
    fs.rmSync(jestDir, { recursive: true, force: true });
    fs.rmSync(tscDir, { recursive: true, force: true });
  });

  fs.writeFileSync(
    path.join(vitestDir, 'package.json'),
    JSON.stringify({
      scripts: {
        typecheck: 'tsc --noEmit',
        lint: 'eslint .',
        build: 'vite build',
        test: 'vitest',
      },
    })
  );

  const vitestChecks = detectChecks(vitestDir, { hasCommand: () => true });
  assert.deepEqual(vitestChecks.map((c) => c.name), ['typecheck', 'lint', 'build', 'test']);
  const vtTest = vitestChecks.find((c) => c.name === 'test');
  assert.ok(vtTest.args.includes('--run'));
  assert.equal(vtTest.env?.CI, 'true');

  fs.writeFileSync(
    path.join(jestDir, 'package.json'),
    JSON.stringify({ scripts: { test: 'jest' } })
  );
  const jestChecks = detectChecks(jestDir, { hasCommand: () => true });
  assert.ok(jestChecks[0].args.includes('--watchAll=false'));

  fs.writeFileSync(path.join(tscDir, 'package.json'), JSON.stringify({ name: 'ts-app' }));
  fs.writeFileSync(path.join(tscDir, 'tsconfig.json'), '{}');
  const tscChecks = detectChecks(tscDir, { hasCommand: () => true });
  assert.equal(tscChecks.length, 1);
  assert.equal(tscChecks[0].name, 'typecheck');
  assert.ok(tscChecks[0].args.includes('tsc'));
  assert.ok(tscChecks[0].args.includes('--noEmit'));
});

test('skips placeholder and watch-only npm test scripts', (t) => {
  const dir = makeTempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  fs.writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify({
      scripts: {
        test: 'echo "Error: no test specified" && exit 1',
        dev: 'vite',
      },
    })
  );
  assert.deepEqual(detectChecks(dir, { hasCommand: () => true }), []);

  fs.writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify({ scripts: { test: 'nodemon index.js' } })
  );
  assert.deepEqual(detectChecks(dir, { hasCommand: () => true }), []);

  fs.writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify({
      scripts: {
        build: 'tsc --watch',
        test: 'jest --watch',
      },
    })
  );
  assert.deepEqual(detectChecks(dir, { hasCommand: () => true }), []);

  fs.writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify({ scripts: { test: 'vitest tests/run' } })
  );
  const vitestRunPath = detectChecks(dir, { hasCommand: () => true });
  assert.ok(vitestRunPath[0].args.includes('--run'));
});

test('detects Python, Go, and Rust checks only when tooling is available', (t) => {
  const pyDir = makeTempDir();
  const goDir = makeTempDir();
  const rustDir = makeTempDir();
  t.after(() => {
    fs.rmSync(pyDir, { recursive: true, force: true });
    fs.rmSync(goDir, { recursive: true, force: true });
    fs.rmSync(rustDir, { recursive: true, force: true });
  });

  fs.writeFileSync(path.join(pyDir, 'pyproject.toml'), '[project]\nname = "demo"\n');
  const pyChecks = detectChecks(pyDir, { hasCommand: (cmd) => cmd === 'ruff' || cmd === 'pytest' });
  assert.deepEqual(pyChecks.map((c) => c.name), ['ruff', 'pytest']);

  fs.writeFileSync(path.join(goDir, 'go.mod'), 'module demo\n');
  const goChecks = detectChecks(goDir, { hasCommand: (cmd) => cmd === 'go' });
  assert.deepEqual(goChecks.map((c) => c.name), ['go vet', 'go test']);

  fs.writeFileSync(path.join(rustDir, 'Cargo.toml'), '[package]\nname = "demo"\n');
  const rustChecks = detectChecks(rustDir, { hasCommand: (cmd) => cmd === 'cargo' });
  assert.deepEqual(rustChecks.map((c) => c.name), ['cargo check', 'cargo test']);
});

test('executes passing and failing checks and enforces timeout', async (t) => {
  const dir = makeTempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const passRes = await runVerification(dir, {
    checks: [{ name: 'ok', command: process.execPath, args: ['-e', 'process.exit(0)'] }],
  });
  assert.equal(passRes.passed, true);
  assert.equal(passRes.checks[0].exitCode, 0);

  const failRes = await runVerification(dir, {
    checks: [{ name: 'fail', command: process.execPath, args: ['-e', 'console.error("boom-marker"); process.exit(1)'] }],
  });
  assert.equal(failRes.passed, false);
  assert.equal(failRes.checks[0].exitCode, 1);
  assert.match(failRes.checks[0].outputTail, /boom-marker/);

  const timeoutRes = await runVerification(dir, {
    timeoutSec: 0.3,
    checks: [{ name: 'hang', command: process.execPath, args: ['-e', 'setTimeout(() => {}, 5000)'] }],
  });
  assert.equal(timeoutRes.passed, false);
  assert.equal(timeoutRes.checks[0].timedOut, true);
});

// Stands in for npm, which runs the real test command as a child that shares its output.
const PARENT_OF_SLOW_CHILD = `
  const { spawn } = require('node:child_process');
  const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 8000)'], { stdio: 'inherit' });
  console.log('child ' + child.pid);
`;

test('a timeout also stops the processes a check started', async (t) => {
  const dir = makeTempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const { checks: [check] } = await runVerification(dir, {
    timeoutSec: 1,
    checks: [{ name: 'tree', command: process.execPath, args: ['-e', PARENT_OF_SLOW_CHILD] }],
  });
  assert.equal(check.timedOut, true);
  assert.ok(check.durationMs < 5000, `returned after ${check.durationMs}ms`);
  const childPid = Number(check.outputTail.match(/child (\d+)/)[1]);
  assert.throws(() => process.kill(childPid, 0), { code: 'ESRCH' });
});

test('interrupting clean-review stops the running check', { skip: process.platform === 'win32' }, async () => {
  const runnerUrl = new URL('../src/verifier/verifyRunner.mjs', import.meta.url).href;
  const script = `
    import { runVerification } from ${JSON.stringify(runnerUrl)};
    await runVerification('.', { checks: [{ name: 'slow', command: 'sh', args: ['-c', 'echo $$ > "$PID_FILE"; sleep 8; true'] }] });
  `;
  const dir = makeTempDir();
  const pidFile = path.join(dir, 'pid');
  const cli = spawn(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, PID_FILE: pidFile } });
  while (!fs.existsSync(pidFile) || !fs.readFileSync(pidFile, 'utf8').trim()) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  const checkPid = Number(fs.readFileSync(pidFile, 'utf8'));
  cli.kill('SIGINT');
  const [, signal] = await once(cli, 'exit');
  fs.rmSync(dir, { recursive: true, force: true });
  assert.equal(signal, 'SIGINT');
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.throws(() => process.kill(checkPid, 0), { code: 'ESRCH' });
});
