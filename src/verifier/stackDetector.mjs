import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const WATCH_OR_DEV_SCRIPT_RE = /\b(?:nodemon|tsx\s+watch|ts-node-dev|vite(?:\s|$)(?!build)|(?:next|nuxt|astro)\s+dev|webpack\s+serve)\b|(?:^|\s)--watch(?:\s|$)|(?:^|\s)--watchAll(?!\s*=\s*false\b)/i;
const PLACEHOLDER_TEST_RE = /no test specified/i;

function defaultHasCommand(cmd) {
  const probe = process.platform === 'win32' ? 'where' : 'which';
  try {
    execFileSync(probe, [cmd], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function detectNodeChecks(rootDir, hasCommand) {
  const pkgPath = path.join(rootDir, 'package.json');
  if (!fs.existsSync(pkgPath) || !hasCommand('npm')) return [];

  let pkg;
  try {
    pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  } catch {
    return [];
  }

  const scripts = pkg.scripts && typeof pkg.scripts === 'object' ? pkg.scripts : {};
  const checks = [];
  const baseEnv = { CI: 'true' };

  if (typeof scripts.typecheck === 'string' && scripts.typecheck.trim() && !WATCH_OR_DEV_SCRIPT_RE.test(scripts.typecheck)) {
    checks.push({ name: 'typecheck', command: 'npm', args: ['run', 'typecheck'], env: baseEnv });
  } else if (fs.existsSync(path.join(rootDir, 'tsconfig.json')) && hasCommand('npx')) {
    checks.push({ name: 'typecheck', command: 'npx', args: ['--no-install', 'tsc', '--noEmit'], env: baseEnv });
  }

  if (typeof scripts.lint === 'string' && scripts.lint.trim() && !WATCH_OR_DEV_SCRIPT_RE.test(scripts.lint)) {
    checks.push({ name: 'lint', command: 'npm', args: ['run', 'lint'], env: baseEnv });
  }

  if (typeof scripts.build === 'string' && scripts.build.trim() && !WATCH_OR_DEV_SCRIPT_RE.test(scripts.build)) {
    checks.push({ name: 'build', command: 'npm', args: ['run', 'build'], env: baseEnv });
  }

  if (typeof scripts.test === 'string' && scripts.test.trim()) {
    const testScript = scripts.test.trim();
    if (!PLACEHOLDER_TEST_RE.test(testScript) && !WATCH_OR_DEV_SCRIPT_RE.test(testScript)) {
      const args = ['test'];
      if (/\bvitest\b/i.test(testScript) && !/(?:^|\s)vitest\s+(?:run\b|--run\b)/i.test(testScript) && !/--run\b/i.test(testScript)) {
        args.push('--', '--run');
      } else if (/\b(?:jest|react-scripts\s+test)\b/i.test(testScript) && !/--watchAll=false/i.test(testScript)) {
        args.push('--', '--watchAll=false');
      }
      checks.push({ name: 'test', command: 'npm', args, env: baseEnv });
    }
  }

  return checks;
}

function hasPythonFiles(rootDir) {
  if (
    fs.existsSync(path.join(rootDir, 'pyproject.toml')) ||
    fs.existsSync(path.join(rootDir, 'pytest.ini')) ||
    fs.existsSync(path.join(rootDir, 'requirements.txt')) ||
    fs.existsSync(path.join(rootDir, 'setup.py'))
  ) {
    return true;
  }
  const entries = fs.readdirSync(rootDir, { withFileTypes: true });
  return entries.some((e) => e.isFile() && e.name.endsWith('.py'));
}

function detectPythonChecks(rootDir, hasCommand) {
  if (!hasPythonFiles(rootDir)) return [];

  const checks = [];
  if (hasCommand('ruff')) {
    checks.push({ name: 'ruff', command: 'ruff', args: ['check', '.'], env: { CI: 'true' } });
  }
  if (hasCommand('mypy')) {
    checks.push({ name: 'mypy', command: 'mypy', args: ['.'], env: { CI: 'true' } });
  }
  if (hasCommand('pytest')) {
    checks.push({ name: 'pytest', command: 'pytest', args: ['-q'], env: { CI: 'true' } });
  }
  return checks;
}

function detectGoChecks(rootDir, hasCommand) {
  if (!fs.existsSync(path.join(rootDir, 'go.mod')) || !hasCommand('go')) return [];
  return [
    { name: 'go vet', command: 'go', args: ['vet', './...'], env: { CI: 'true' } },
    { name: 'go test', command: 'go', args: ['test', './...'], env: { CI: 'true' } },
  ];
}

function detectRustChecks(rootDir, hasCommand) {
  if (!fs.existsSync(path.join(rootDir, 'Cargo.toml')) || !hasCommand('cargo')) return [];
  return [
    { name: 'cargo check', command: 'cargo', args: ['check'], env: { CI: 'true' } },
    { name: 'cargo test', command: 'cargo', args: ['test'], env: { CI: 'true' } },
  ];
}

export function detectChecks(rootDir, options = {}) {
  const resolved = path.resolve(rootDir);
  const hasCommand = options.hasCommand ?? defaultHasCommand;

  return [
    ...detectNodeChecks(resolved, hasCommand),
    ...detectPythonChecks(resolved, hasCommand),
    ...detectGoChecks(resolved, hasCommand),
    ...detectRustChecks(resolved, hasCommand),
  ];
}
