import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { collectFiles } from '../src/scanner/fileCollector.mjs';

function makeTempDir(prefix = 'clean-review-fc-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(root, relPath, content = 'export const x = 1;\n') {
  const full = path.join(root, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

test('collects source files, ignores default dirs/lockfiles/binaries, and honors .gitignore', (t) => {
  const dir = makeTempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  writeFile(dir, '.gitignore', 'ignored.ts\ncustom-out/\n');
  writeFile(dir, 'src/app.ts', 'export const ok = true;\n');
  writeFile(dir, 'node_modules/pkg/index.js', 'module.exports = 1;\n');
  writeFile(dir, 'dist/bundle.js', 'console.log(1);\n');
  writeFile(dir, 'package-lock.json', '{}');
  writeFile(dir, 'src/app.min.js', 'var a=1;');
  writeFile(dir, 'assets/logo.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01]));
  writeFile(dir, 'ignored.ts', 'export const nope = 1;\n');
  writeFile(dir, 'custom-out/gen.ts', 'export const nope2 = 1;\n');

  const result = collectFiles(dir);
  const relPaths = result.files.map((f) => f.relPath).sort();

  assert.deepEqual(relPaths, ['src/app.ts']);
  assert.equal(result.files[0].ext, '.ts');
  assert.equal(result.files[0].isTest, false);
  assert.equal(result.files[0].isCli, false);
});

test('classifies CLI and test files automatically', (t) => {
  const dir = makeTempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  writeFile(dir, 'package.json', JSON.stringify({ name: 'demo', bin: { mytool: 'scripts/entry.mjs' } }));
  writeFile(dir, 'scripts/entry.mjs', 'console.log("hi");\n');
  writeFile(dir, 'bin/run.js', 'console.log("run");\n');
  writeFile(dir, 'src/cli.ts', 'console.log("cli");\n');
  writeFile(dir, 'src/app.test.ts', 'console.log("test");\n');
  writeFile(dir, 'tests/helper.py', 'print("py test")\n');
  writeFile(dir, 'src/core.ts', 'export const v = 42;\n');
  writeFile(dir, 'src/cloud/tests.rs', 'use super::*;\n');
  writeFile(dir, 'src/latest.rs', 'pub fn run() {}\n');

  const result = collectFiles(dir);
  const byPath = new Map(result.files.map((f) => [f.relPath, f]));

  assert.equal(byPath.get('scripts/entry.mjs')?.isCli, true);
  assert.equal(byPath.get('bin/run.js')?.isCli, true);
  assert.equal(byPath.get('src/cli.ts')?.isCli, true);
  assert.equal(byPath.get('src/app.test.ts')?.isTest, true);
  assert.equal(byPath.get('tests/helper.py')?.isTest, true);
  assert.equal(byPath.get('src/cloud/tests.rs')?.isTest, true);
  assert.equal(byPath.get('src/latest.rs')?.isTest, false);
  assert.equal(byPath.get('src/core.ts')?.isCli, false);
  assert.equal(byPath.get('src/core.ts')?.isTest, false);
});

test('scopes to --staged and --diff files in a git repo', (t) => {
  const dir = makeTempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  execFileSync('git', ['init'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir, stdio: 'ignore' });

  writeFile(dir, 'a.js', 'export const a = 1;\n');
  writeFile(dir, 'b.js', 'export const b = 1;\n');
  writeFile(dir, 'c.js', 'export const c = 1;\n');
  execFileSync('git', ['add', '.'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: dir, stdio: 'ignore' });

  writeFile(dir, 'a.js', 'export const a = 2;\n');
  writeFile(dir, 'b.js', 'export const b = 2;\n');
  execFileSync('git', ['add', 'b.js'], { cwd: dir, stdio: 'ignore' });

  const staged = collectFiles(dir, { staged: true });
  assert.deepEqual(staged.files.map((f) => f.relPath), ['b.js']);

  const diff = collectFiles(dir, { diffRef: true });
  assert.deepEqual(diff.files.map((f) => f.relPath).sort(), ['a.js', 'b.js']);
});

test('throws clear error when --diff or --staged is used outside a git repo', (t) => {
  const dir = makeTempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  writeFile(dir, 'a.js', 'export const a = 1;\n');

  assert.throws(
    () => collectFiles(dir, { staged: true }),
    /not a git repository/i
  );
  assert.throws(
    () => collectFiles(dir, { diffRef: 'HEAD' }),
    /not a git repository/i
  );
});

test('scopes --diff and --staged inside git subdirectories, unborn repos, and rejects invalid ref/dir', (t) => {
  const dir = makeTempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  assert.throws(
    () => collectFiles(path.join(dir, 'does-not-exist')),
    /does not exist|not a directory/i
  );

  execFileSync('git', ['init'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir, stdio: 'ignore' });

  writeFile(dir, 'packages/api/init.js', 'export const a = 1;\n');
  execFileSync('git', ['add', 'packages/api/init.js'], { cwd: dir, stdio: 'ignore' });

  const unborn = collectFiles(path.join(dir, 'packages', 'api'), { diffRef: true });
  assert.deepEqual(unborn.files.map((f) => f.relPath), ['init.js']);

  execFileSync('git', ['commit', '-m', 'init'], { cwd: dir, stdio: 'ignore' });
  writeFile(dir, 'packages/api/init.js', 'export const a = 2;\n');

  const subDiff = collectFiles(path.join(dir, 'packages', 'api'), { diffRef: true });
  assert.deepEqual(subDiff.files.map((f) => f.relPath), ['init.js']);

  assert.throws(
    () => collectFiles(dir, { diffRef: 'nonexistent-branch-ref-xyz' }),
    /git diff failed|invalid git ref/i
  );
});

