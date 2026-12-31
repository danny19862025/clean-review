import test from 'node:test';
import assert from 'node:assert/strict';
import { computeScore, scanFileContent } from '../src/scanner/scanEngine.mjs';

const rulesIn = (file, code) => scanFileContent(file, code).map((f) => f.ruleId);
const hits = (file, code, rule) => assert.ok(rulesIn(file, code).includes(rule), `${rule} missed in: ${code}`);
const clean = (file, code) => assert.deepEqual(rulesIn(file, code), [], code);

test('finds SQL built from interpolated values', () => {
  hits('a.js', 'db.query(`SELECT * FROM users WHERE id = ${id}`);', 'sql-injection');
  hits('a.js', 'await db.query(\n  `SELECT *\n   FROM users\n   WHERE id = ${req.params.id}`\n);', 'sql-injection');
  hits('a.ts', 'db.query<User[]>(`SELECT * FROM users WHERE id = ${id}`);', 'sql-injection');
  hits('a.js', "db.execute('DELETE FROM t WHERE id = ' + id);", 'sql-injection');
  hits('a.py', 'cur.execute(f"SELECT * FROM t WHERE id={x}")', 'sql-injection');
  hits('a.py', 'cur.execute("SELECT * FROM t WHERE id=%s" % x)', 'sql-injection');
});

test('accepts parameterised SQL and safe interpolation', () => {
  clean('a.js', "db.query('SELECT * FROM users WHERE id = $1', [id]);");
  clean('a.js', 'const rows = await sql`SELECT * FROM users WHERE id = ${id}`;');
  clean('a.js', 'db.query(`SELECT * FROM ${USERS_TABLE} WHERE id IN (${placeholders})`, ids);');
  clean('a.py', 'cur.execute("SELECT * FROM t WHERE id=%s", (x,))');
  clean('a.py', 'cur.execute(f"SELECT * FROM {TABLE} WHERE id IN ({placeholders})", ids)');
  clean('a.js', '// db.query(`SELECT ${id}`) was unsafe');
});

test('finds async forEach, disabled TLS checks, unsafe yaml and mutable defaults', () => {
  hits('a.js', 'xs.forEach(async (x) => { await save(x); });', 'async-foreach');
  hits('a.js', 'const o = { rejectUnauthorized: false };', 'tls-verification-disabled');
  hits('a.js', "process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';", 'tls-verification-disabled');
  hits('a.py', 'requests.get(\n    url,\n    verify=False,\n)', 'tls-verification-disabled');
  hits('a.py', 'import yaml\nyaml.load(data)', 'unsafe-yaml-load');
  hits('a.py', 'def f(a, b=[]):\n    return b', 'mutable-default-arg');
  hits('a.py', 'def f(\n    a,\n    b: dict = {},\n):\n    return b', 'mutable-default-arg');
});

test('accepts the safe forms of those patterns', () => {
  clean('a.js', 'xs.forEach((x) => save(x));');
  clean('a.js', 'const o = { rejectUnauthorized: true };');
  clean('a.py', 'import yaml\nyaml.load(data, Loader=yaml.SafeLoader)');
  clean('a.py', 'import yaml\nyaml.load(data, Loader=yaml.BaseLoader)');
  clean('a.py', "from ruamel.yaml import YAML\nyaml = YAML(typ='safe')\nyaml.load(data)");
  clean('a.py', 'yaml.safe_load(data)');
  clean('a.py', 'def f(a=None, b=()):\n    c = []\n    return c');
  clean('a.py', 'def f(a): return g(b=[])');
});

test('comments that explain why are kept, narration is flagged', () => {
  clean('a.js', '// Handle the case where the socket closes before the ACK arrives.\na();');
  clean('a.js', '// Return early: retries here would double-charge the customer.\na();');
  clean('a.js', '// Create the pool lazily because tests never connect.\na();');
  clean('a.js', '// Update the cursor\n// so the next page starts after the last row we saw.\na();');
  hits('a.js', '// Loop through users\na();', 'ai-filler-comment');
  hits('a.js', '// Check if user exists\na();', 'ai-filler-comment');
  hits('a.py', '# Initialize the database connection\na()', 'ai-filler-comment');
});

test('abstract methods may raise NotImplementedError', () => {
  clean('a.py', 'class A(ABC):\n    @abstractmethod\n    def f(self):\n        """Doc."""\n        raise NotImplementedError');
  hits('a.py', 'class A:\n    def f(self):\n        raise NotImplementedError', 'placeholder-stub');
});

test('scans .mts and .cts files and only the script part of Vue and Svelte files', () => {
  hits('a.mts', 'eval(x);', 'unsafe-eval');
  hits('a.cts', 'export const a: any = 1;', 'type-escape-hatch');
  const vue = '<template>\n  <p>Never call eval(x)</p>\n</template>\n<script setup lang="ts">\nconst a: any = eval(x);\n</script>\n';
  const found = scanFileContent('A.vue', vue).map((f) => `${f.line} ${f.ruleId}`).sort();
  assert.deepEqual(found, ['5 type-escape-hatch', '5 unsafe-eval']);
  hits('A.svelte', '<script>eval(x)</script>', 'unsafe-eval');
});

const longBody = (indent) => Array.from({ length: 100 }, () => `${indent}step()`).join('\n');

test('code after a triple-quoted string is still scanned, and its text is not', () => {
  hits('a.py', 'SQL = """\nselect 1\n"""\neval(x)\n', 'unsafe-eval');
  hits('a.py', 'r"""\nraw docstring\n"""\neval(x)\n', 'unsafe-eval');
  hits('a.py', 'cur.execute(f"""\n  SELECT * FROM t WHERE id={x}\n""")', 'sql-injection');
  hits('a.py', 'check("""\na\n""", """\nb\n""")\neval(x)\n', 'unsafe-eval');
  hits('a.py', 'S = """\nan escaped \\\\""" quote\n"""\neval(x)\n'.replace('\\\\', '\\'), 'unsafe-eval');
  clean('a.py', 'HELP = """\neval(x) runs code \u2705\n"""\n');
  hits('a.py', '"""\nReady \u2705\n"""\n', 'emoji-in-code');
});

test('comment openers inside comments, templates and regexes do not hide the code after them', () => {
  hits('a.js', '// matches src/*\neval(x);', 'unsafe-eval');
  hits('a.js', 'const g = `src/*`;\neval(x);', 'unsafe-eval');
  hits('a.js', "const p = q.replace(/\\/*$/, '');\neval(x);", 'unsafe-eval');
  clean('a.js', '/* see http://example.com\neval(x);\n*/');
});

test('eval and shell checks only report real calls', () => {
  clean('a.py', 'class Model:\n    def eval(self):\n        return 1\n');
  hits('a.py', 'def f(x=eval(y)):\n    return x\n', 'unsafe-eval');
  const calls = scanFileContent('a.py', 'subprocess.run(["ls"])\nsubprocess.run(\n    cmd,\n    shell=True,\n)\n');
  assert.deepEqual(calls.map((f) => [f.ruleId, f.line, f.endLine]), [['command-injection', 2, 5]]);
});

test('measures functions whose signature or strings contain braces and closing brackets', () => {
  hits('a.py', `def f(\n    a,\n) -> int:\n${longBody('    ')}\n`, 'oversized-function');
  hits('a.py', `def f():\n    s = """\nflush left\n"""\n${longBody('    ')}\n`, 'oversized-function');
  clean('a.py', `DOC = """\ndef f():\n${longBody('    ')}\n"""\n`);
  clean('a.py', `def f(\n    a,\n):\n    return a\n\n${longBody('')}\n`);
  hits('a.js', `function f(\n  a,\n  opts = {},\n) {\n${longBody('  ')}\n}`, 'oversized-function');
  clean('a.js', `const v = (() => {\n  return 1;\n})();\n${longBody('')}\nif (v) {\n  step();\n}`);
  hits('a.js', `function f() {\n  if (c === '{') return;\n${longBody('  ')}\n}`, 'oversized-function');
  hits('a.js', `function f(u) {\n  if (/^https?:\\/\\//.test(u)) {\n    g();\n  }\n${longBody('  ')}\n}`, 'oversized-function');
  clean('a.js', `function f(\n  a,\n  opts = {},\n) {\n  return a;\n}\n${longBody('')}`);
});

test('catches appended HTML and any FIXME, but not copyright signs', () => {
  hits('a.js', 'node.innerHTML += value;', 'unsafe-dom-xss');
  clean('a.js', "if (node.innerHTML == '') reset();");
  hits('a.js', '// FIXME: breaks on empty input\nrun();', 'placeholder-stub');
  clean('a.js', '// TODO: discuss with the API team\nrun();');
  clean('a.js', '// \u00a9 2026 Acme\u2122\nrun();');
});

test('one suppression can list several rules', () => {
  clean('a.js', '// clean-review-ignore-next-line unsafe-eval, debug-leftover\nconsole.log(eval(x));');
  hits('a.js', '// clean-review-ignore-next-line debug-leftover because it is a tool\neval(x);', 'unsafe-eval');
});

test('command-line scripts may print, but not keep debugger calls', () => {
  clean('tools/build.py', 'def main():\n    print("built")\n\n\nif __name__ == "__main__":\n    main()');
  clean('tools/build.py', '#!/usr/bin/env python3\nprint("built")');
  clean('tools/build.py', 'import sys\nprint(sys.argv[1])');
  clean('tools/build.mjs', '#!/usr/bin/env node\nconsole.log("built");');
  hits('tools/build.py', '#!/usr/bin/env python3\nbreakpoint()', 'debug-leftover');
  hits('tools/build.mjs', '#!/usr/bin/env node\ndebugger;', 'debug-leftover');
  hits('app/service.py', '# run with sys.argv\nprint(user)', 'debug-leftover');
  hits('app/service.py', 'HELP = """\nif __name__ == "__main__":\n"""\nprint(user)', 'debug-leftover');
});

test('secrets are ignored only inside an inline Rust test module', () => {
  const secret = `const KEY: &str = "${['AKIA', 'QWERTYUIOPASDFGH'].join('')}";`;
  const testModule = `#[cfg(test)]\n#[allow(dead_code)]\nmod tests {\n    ${secret}\n}`;
  clean('src/a.rs', testModule);
  hits('src/a.rs', secret, 'hardcoded-secret');
  hits('src/a.rs', `${testModule}\n${secret}`, 'hardcoded-secret');
  hits('src/a.rs', `#[cfg(test)]\nmod tests;\n${secret}\nmod live {\n}`, 'hardcoded-secret');
  hits('src/a.rs', `#[cfg(not(test))]\nmod live {\n    ${secret}\n}`, 'hardcoded-secret');
  hits('src/a.rs', `#[cfg(test)]\nmod tests {\n    ${secret}`, 'hardcoded-secret');
});

test('style findings cannot use up the whole score, but real problems can', () => {
  const findings = (category, severity, count) => Array.from({ length: count }, () => ({ category, severity }));
  assert.equal(computeScore(findings('anti-vibe', 'LOW', 5)), 95);
  assert.equal(computeScore(findings('anti-vibe', 'MEDIUM', 200)), 60);
  assert.equal(computeScore([...findings('anti-vibe', 'MEDIUM', 200), ...findings('security', 'CRITICAL', 1)]), 35);
  assert.equal(computeScore(findings('security', 'CRITICAL', 4)), 0);
  assert.equal(computeScore(findings('bug', 'MEDIUM', 25)), 0);
});

test('command-injection catches joined shell text but not regular expressions', () => {
  hits('a.js', "exec('rm -rf ' + dir);", 'command-injection');
  hits('a.js', 'execSync("ls " + dir, opts);', 'command-injection');
  hits('a.js', 'child_process.exec(`rm ${dir}`);', 'command-injection');
  hits('a.js', 'store.exec(`rm ${dir}`);', 'command-injection');
  clean('a.js', "exec('npm run ' + 'build');");
  clean('a.js', "exec('npm test');");
  for (const receiver of ['re', 'tokenRe', 'LINE_RE', 'regex', 'urlPattern', '/a+/g']) {
    clean('a.js', `const m = ${receiver}.exec(\`\${x}\`);`);
    clean('a.js', `const m = ${receiver}.exec('a' + x);`);
  }
});
