import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scanFileContent, scanProject } from '../src/scanner/scanEngine.mjs';

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'clean-review-scan-'));
}

test('detects CRITICAL and HIGH security rules in JS/TS and Python', () => {
  const fakeAws = ['AKIA', '1234567890ABCDEF'].join('');
  const fakeStripe = ['sk', 'live', '1234567890abcdefghijklmn'].join('_');
  const fakeGh = ['ghp', '1234567890abcdefghijklmnopqrstuvwxyz'].join('_');

  const jsCode = [
    `const aws = "${fakeAws}";`,
    `const stripe = "${fakeStripe}";`,
    `const gh = "${fakeGh}";`,
    'const secret = process.env.JWT_SECRET || "dev-fallback";',
    'const out = eval(userInput);',
    'execSync(`rm -rf ${target}`);',
    'element.innerHTML = payload;',
    'app.use(cors({ origin: "*", credentials: true }));',
  ].join('\n');

  const jsFindings = scanFileContent('src/server.ts', jsCode);
  const jsRules = new Set(jsFindings.map((f) => f.ruleId));

  assert.ok(jsRules.has('hardcoded-secret'));
  assert.ok(jsRules.has('hardcoded-fallback-secret'));
  assert.ok(jsRules.has('unsafe-eval'));
  assert.ok(jsRules.has('command-injection'));
  assert.ok(jsRules.has('unsafe-dom-xss'));
  assert.ok(jsRules.has('permissive-cors'));

  const byRule = new Map(jsFindings.map((f) => [f.ruleId, f.severity]));
  assert.equal(byRule.get('hardcoded-secret'), 'CRITICAL');
  assert.equal(byRule.get('unsafe-eval'), 'CRITICAL');
  assert.equal(byRule.get('command-injection'), 'CRITICAL');
  assert.equal(byRule.get('hardcoded-fallback-secret'), 'HIGH');
  assert.equal(byRule.get('unsafe-dom-xss'), 'HIGH');
  assert.equal(byRule.get('permissive-cors'), 'HIGH');

  const pyCode = [
    'import os, subprocess',
    'KEY = os.getenv("API_SECRET", "changeme")',
    'subprocess.run(f"ls {user_path}", shell=True)',
    'eval(user_expr)',
  ].join('\n');

  const pyRules = new Set(scanFileContent('app/runner.py', pyCode).map((f) => f.ruleId));
  assert.ok(pyRules.has('hardcoded-fallback-secret'));
  assert.ok(pyRules.has('command-injection'));
  assert.ok(pyRules.has('unsafe-eval'));
});

test('avoids secret false positives on .env.example, placeholders, and test files', () => {
  const fakeAws = ['AKIA', '1234567890ABCDEF'].join('');
  const fakeStripePlaceholder = ['sk', 'live', 'your_stripe_key_placeholder_123456'].join('_');
  const sampleEnv = [
    `AWS_ACCESS_KEY_ID=${fakeAws}`,
    `STRIPE_KEY=${fakeStripePlaceholder}`,
  ].join('\n');

  assert.equal(
    scanFileContent('.env.example', sampleEnv).filter((f) => f.ruleId === 'hardcoded-secret').length,
    0
  );
  assert.equal(
    scanFileContent('test/auth.test.ts', `const k = "${fakeAws}";`, { isTest: true })
      .filter((f) => f.ruleId === 'hardcoded-secret').length,
    0
  );
  assert.equal(
    scanFileContent('src/config.ts', 'const k = "your_api_key_here";')
      .filter((f) => f.ruleId === 'hardcoded-secret').length,
    0
  );
});

test('detects anti-vibe-code rules in JS/TS and Python', () => {
  const tsCode = [
    '// ================================================',
    '// Import necessary modules',
    'export function run(input: any) {',
    '  // TODO: implement real logic',
    '  console.log("🚀 starting run", input);',
    '  debugger;',
    '  try { work(input); } catch (e) {}',
    '  // @ts-ignore',
    '  return input as any;',
    '}',
  ].join('\n');

  const tsFindings = scanFileContent('src/service.ts', tsCode);
  const tsRules = new Set(tsFindings.map((f) => f.ruleId));
  assert.ok(tsRules.has('ai-filler-comment'));
  assert.ok(tsRules.has('type-escape-hatch'));
  assert.ok(tsRules.has('placeholder-stub'));
  assert.ok(tsRules.has('emoji-in-code'));
  assert.ok(tsRules.has('debug-leftover'));
  assert.ok(tsRules.has('empty-catch'));

  const pyCode = [
    '# Helper function to load data',
    'def load(x):',
    '    # 🔥 quick hack',
    '    breakpoint()',
    '    print(x)',
    '    try:',
    '        raise NotImplementedError()',
    '    except Exception:',
    '        pass',
  ].join('\n');

  const pyRules = new Set(scanFileContent('app/loader.py', pyCode).map((f) => f.ruleId));
  assert.ok(pyRules.has('ai-filler-comment'));
  assert.ok(pyRules.has('emoji-in-code'));
  assert.ok(pyRules.has('debug-leftover'));
  assert.ok(pyRules.has('placeholder-stub'));
  assert.ok(pyRules.has('empty-catch'));
});

test('respects JSX/Markdown/CLI/test exemptions for emoji and debug-leftover', () => {
  const jsx = 'export function Hero() { return <span>🚀 Launch now</span>; }\n';
  assert.equal(
    scanFileContent('src/Hero.tsx', jsx).filter((f) => f.ruleId === 'emoji-in-code').length,
    0
  );

  const md = '# 🚀 Welcome\n';
  assert.equal(
    scanFileContent('README.md', md).filter((f) => f.ruleId === 'emoji-in-code').length,
    0
  );

  assert.equal(
    scanFileContent('bin/cli.mjs', 'console.log("ok");\n', { isCli: true })
      .filter((f) => f.ruleId === 'debug-leftover').length,
    0
  );
  assert.equal(
    scanFileContent('test/demo.test.mjs', 'console.log("ok");\n', { isTest: true })
      .filter((f) => f.ruleId === 'debug-leftover').length,
    0
  );
});

test('detects oversized-file (>450 lines) and oversized-function (>90 lines) for JS/TS and Python', () => {
  const longBody = Array.from({ length: 95 }, (_, i) => `  total += ${i};`).join('\n');
  const longJs = `export function bigCalc() {\n  let total = 0;\n${longBody}\n  return total;\n}\n`;
  const jsFindings = scanFileContent('src/big.js', longJs);
  const jsFn = jsFindings.find((f) => f.ruleId === 'oversized-function');
  assert.ok(jsFn);
  assert.equal(jsFn.line, 1);
  assert.equal(jsFn.severity, 'MEDIUM');

  const pyBody = Array.from({ length: 95 }, (_, i) => `    total += ${i}`).join('\n');
  const longPy = `def big_calc():\n    total = 0\n${pyBody}\n    return total\n`;
  const pyFindings = scanFileContent('app/big.py', longPy);
  const pyFn = pyFindings.find((f) => f.ruleId === 'oversized-function');
  assert.ok(pyFn);
  assert.equal(pyFn.line, 1);

  const hugeFile = Array.from({ length: 460 }, (_, i) => `const v${i} = ${i};`).join('\n');
  const fileFindings = scanFileContent('src/huge.js', hugeFile);
  assert.ok(fileFindings.some((f) => f.ruleId === 'oversized-file'));
});

test('handles inline suppressions with rule-id specificity and file-level suppression', () => {
  const targeted = [
    '// clean-review-ignore-next-line unsafe-eval',
    'console.log(eval(x));',
  ].join('\n');

  const findings = scanFileContent('src/app.js', targeted);
  assert.equal(findings.some((f) => f.ruleId === 'unsafe-eval'), false);
  assert.equal(findings.some((f) => f.ruleId === 'debug-leftover'), true);

  const fileIgnored = [
    '// clean-review-ignore-file',
    'const s = eval(x);',
    'console.log("🚀");',
  ].join('\n');
  assert.equal(scanFileContent('src/legacy.js', fileIgnored).length, 0);
});

test('computes score and applies default vs --strict pass/fail gates', (t) => {
  const dir = makeTempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'src/smelly.ts'),
    '// Import necessary modules\nexport const x: any = 1;\n'
  );

  const normal = scanProject(dir, { strict: false });
  assert.equal(normal.passed, true);
  assert.ok(normal.counts.MEDIUM >= 2);
  assert.ok(normal.score < 100);

  const strict = scanProject(dir, { strict: true });
  assert.equal(strict.passed, false);

  fs.writeFileSync(
    path.join(dir, 'src/bad.ts'),
    'export function f() { try { a(); } catch (e) {} }\n'
  );
  const withHigh = scanProject(dir, { strict: false });
  assert.equal(withHigh.passed, false);
  assert.ok(withHigh.counts.HIGH >= 1);
});

test('does not false-positive on code patterns mentioned inside ordinary string literals', () => {
  const safeCode = [
    'export const msg1 = "Avoid eval() and new Function() in production";',
    'export const msg2 = "Remove stray debugger or console.log calls";',
    'export const msg3 = "Never write try { a(); } catch (e) {} or innerHTML = x";',
    'export const msg4 = "Avoid TODO: implement stubs";',
  ].join('\n');

  assert.deepEqual(scanFileContent('src/messages.js', safeCode), []);
});

test('ignores trailing comments, template literals, and block comments while catching multiline empty-catch and subprocess', () => {
  const safeCode = [
    'const x = safeParse(s); // replaces eval(s)',
    'const msg = `avoid eval(x) and innerHTML = y`;',
    '/*',
    '  eval(legacyInput)',
    '*/',
    'export const ok = x + msg;',
  ].join('\n');
  assert.deepEqual(scanFileContent('src/safe.js', safeCode), []);

  const pyDocstring = [
    'def safe():',
    '    """',
    '    Do not use eval(x) here.',
    '    """',
    '    return 1  # avoid eval(x)',
  ].join('\n');
  assert.deepEqual(scanFileContent('app/safe.py', pyDocstring), []);

  const multilineCatch = [
    'export function run() {',
    '  try {',
    '    work();',
    '  } catch (err) {',
    '  }',
    '}',
  ].join('\n');
  assert.ok(scanFileContent('src/catch.js', multilineCatch).some((f) => f.ruleId === 'empty-catch'));

  const multilineSubprocess = [
    'import subprocess',
    'def run(cmd):',
    '    subprocess.run(',
    '        cmd,',
    '        shell=True,',
    '    )',
  ].join('\n');
  assert.ok(scanFileContent('app/sub.py', multilineSubprocess).some((f) => f.ruleId === 'command-injection'));
});

test('backup files are checked for secrets but not for size or style', () => {
  const huge = '{}\n'.repeat(460);
  assert.deepEqual(scanFileContent('state.json.bak', huge), []);
  assert.deepEqual(scanFileContent('app.js.orig', huge), []);

  const fakeAws = ['AKIA', '1234567890ABCDEF'].join('');
  const findings = scanFileContent('config.js.bak', `key = "${fakeAws}"`);
  assert.deepEqual(findings.map((f) => f.ruleId), ['hardcoded-secret']);
});
