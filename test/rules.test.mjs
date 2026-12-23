import test from 'node:test';
import assert from 'node:assert/strict';
import { scanFileContent } from '../src/scanner/scanEngine.mjs';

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
