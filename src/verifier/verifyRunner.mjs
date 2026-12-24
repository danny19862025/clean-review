import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { detectChecks } from './stackDetector.mjs';

const WIN_CMD_SHIMS = new Set(['npm', 'npx', 'pnpm', 'yarn']);
const MAX_OUTPUT_LINES = 60;
const INTERRUPT_SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];

function trimOutputTail(text) {
  const lines = text.trimEnd().split(/\r?\n/);
  if (lines.length <= MAX_OUTPUT_LINES) return text.trim();
  return lines.slice(-MAX_OUTPUT_LINES).join('\n').trim();
}

function terminateTree(child) {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    try {
      execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      return;
    } catch {
      child.kill();
      return;
    }
  }
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch (err) {
    if (err.code !== 'ESRCH') throw err;
  }
}

// A check runs in its own process group, which Ctrl+C in the terminal does not reach.
function stopTreeWhenInterrupted(child) {
  if (process.platform === 'win32') return () => {};
  const onSignal = (signal) => {
    removeListeners();
    terminateTree(child);
    process.kill(process.pid, signal);
  };
  const removeListeners = () => {
    for (const signal of INTERRUPT_SIGNALS) process.removeListener(signal, onSignal);
  };
  for (const signal of INTERRUPT_SIGNALS) process.on(signal, onSignal);
  return removeListeners;
}

function spawnCheck(check, cwd) {
  const env = { ...process.env, CI: 'true', ...(check.env ?? {}) };
  if (process.platform === 'win32' && WIN_CMD_SHIMS.has(check.command.toLowerCase())) {
    const comspec = process.env.ComSpec || 'cmd.exe';
    return spawn(comspec, ['/d', '/s', '/c', check.command, ...check.args], {
      cwd,
      env,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  }

  // Elsewhere, killing npm alone leaves the test it started running, so each check gets its own
  // process group that can be stopped as a whole.
  return spawn(check.command, check.args, {
    cwd,
    env,
    detached: process.platform !== 'win32',
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function runSingleCheck(check, cwd, timeoutMs) {
  return new Promise((resolve) => {
    const start = Date.now();
    const displayCommand = [check.command, ...check.args].join(' ');
    const child = spawnCheck(check, cwd);
    const removeListeners = stopTreeWhenInterrupted(child);

    let output = '';
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      terminateTree(child);
    }, timeoutMs);

    child.stdout?.on('data', (chunk) => {
      output += chunk.toString('utf8');
    });
    child.stderr?.on('data', (chunk) => {
      output += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      removeListeners();
      resolve({
        name: check.name,
        command: displayCommand,
        passed: false,
        exitCode: null,
        timedOut: false,
        durationMs: Date.now() - start,
        outputTail: err.message,
      });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      removeListeners();
      const passed = !timedOut && code === 0;
      resolve({
        name: check.name,
        command: displayCommand,
        passed,
        exitCode: code,
        timedOut,
        durationMs: Date.now() - start,
        outputTail: passed ? '' : trimOutputTail(output),
      });
    });
  });
}

export async function runVerification(rootDir, options = {}) {
  const cwd = path.resolve(rootDir);
  if (!fs.existsSync(cwd) || !fs.statSync(cwd).isDirectory()) {
    throw new Error(`Target directory does not exist or is not a directory: ${cwd}`);
  }
  const timeoutSec = options.timeoutSec ?? 120;
  const timeoutMs = Math.max(100, Math.floor(timeoutSec * 1000));
  const checksToRun = options.checks ?? detectChecks(cwd);

  const results = [];
  for (const check of checksToRun) {
    const res = await runSingleCheck(check, cwd, timeoutMs);
    results.push(res);
  }

  return {
    checks: results,
    passed: results.every((r) => r.passed),
  };
}
