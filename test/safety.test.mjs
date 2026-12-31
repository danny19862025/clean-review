import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { installCleanReview, uninstallCleanReview } from '../src/installer/installer.mjs';
import { formatReport } from '../src/reporter.mjs';
import { maskSecrets } from '../src/scanner/secrets.mjs';
import { scanFileContent } from '../src/scanner/scanEngine.mjs';
import { makeTempDir, write } from './helpers.mjs';

const AWS = ['AKIA', 'QWERTYUIOPASDFGH'].join('');
const secretsIn = (line) => scanFileContent('src/a.js', line).filter((f) => f.ruleId === 'hardcoded-secret');

test('findings never contain the secret, whichever rule reports the line', () => {
  const findings = scanFileContent('src/a.js', `console.log(eval("${AWS}"));`);
  assert.ok(findings.length >= 3);
  assert.equal(JSON.stringify(findings).includes(AWS), false);
  assert.match(findings[0].snippet, /AKIA\*{4}/);
});

test('verification output is masked in text and JSON reports', () => {
  const verify = {
    passed: false,
    checks: [{ name: 'test', command: 'npm test', passed: false, durationMs: 1, outputTail: `key ${AWS}` }],
  };
  assert.equal(formatReport({ verify }).includes(AWS), false);
  assert.equal(formatReport({ verify }, { json: true }).includes(AWS), false);
});

test('mentioning a private key header does not hide the code after it', () => {
  const code = `const header = '-----BEGIN ${'PRIVATE KEY'}-----';\nconst next = login();\nrun(next);`;
  assert.equal(maskSecrets(code), code);
});

test('masking a private key hides its body and keeps the line count', () => {
  const kind = 'PRIVATE KEY';
  const pem = `a\n-----BEGIN ${kind}-----\nMIIEvQIBADANBgkqhkiG9w0BAQEF\nxyzTail\n-----END ${kind}-----\nb`;
  const masked = maskSecrets(pem);
  assert.equal(masked.split('\n').length, 6);
  assert.equal(/MIIEv|xyzTail/.test(masked), false);
  const inline = maskSecrets(`k = "-----BEGIN ${kind}-----\\nMIIEvQIBADAN\\n-----END ${kind}-----"; go();`);
  assert.equal(inline.includes('MIIEv'), false);
  assert.ok(inline.endsWith('go();'));
  assert.ok(masked.startsWith('a\n') && masked.endsWith('\nb'));
});

test('placeholder words excuse a secret only inside the value itself', () => {
  assert.equal(secretsIn(`const k = '${AWS}'; // sample account`).length, 1);
  assert.equal(secretsIn(`const k = '${['AKIA', 'IOSFODNN7EXAMPLE'].join('')}';`).length, 0);
  assert.equal(secretsIn('const u = `postgres://${user}:${pass}@${host}/db`;').length, 0);
  assert.equal(secretsIn('u = f"postgresql://{s.user}:{s.password}@{s.host}/{s.db}"').length, 0);
  assert.equal(secretsIn("const u = 'postgres://admin:hunter22@db.internal/app';").length, 1);
  assert.equal(secretsIn("const u = 'postgres://admin:hunter22@db.example.com/app';").length, 0);
});

test('install and uninstall leave a personal /review command untouched', (t) => {
  const homeDir = makeTempDir(t);
  const command = path.join(homeDir, '.claude', 'commands', 'review.md');
  write(homeDir, '.claude/commands/review.md', 'my own command\n');

  const installed = installCleanReview({ homeDir, targets: ['claude'], skipLink: true });
  assert.equal(fs.readFileSync(command, 'utf8'), 'my own command\n');
  assert.equal(installed.installed.includes(command), false);
  assert.ok(installed.warnings.some((w) => w.includes(command)));

  const removed = uninstallCleanReview({ homeDir, targets: ['claude'] });
  assert.equal(fs.readFileSync(command, 'utf8'), 'my own command\n');
  assert.equal(removed.removed.includes(command), false);
});

test('a /review command written by an older clean-review is still updated and removed', (t) => {
  const homeDir = makeTempDir(t);
  const command = path.join(homeDir, '.claude', 'commands', 'review.md');
  const legacy = '---\ndescription: Run CodeRabbit-style bug audit, anti-vibe-code cleanup, and re-run verification loop\n---\nold\n';
  write(homeDir, '.claude/commands/review.md', legacy);

  installCleanReview({ homeDir, targets: ['claude'], skipLink: true });
  assert.notEqual(fs.readFileSync(command, 'utf8'), legacy);
  uninstallCleanReview({ homeDir, targets: ['claude'] });
  assert.equal(fs.existsSync(command), false);
});

test('zero verification checks is reported as not run', () => {
  const text = formatReport({ verify: { passed: true, checks: [] } });
  assert.match(text, /Verify: NOT RUN/);
  assert.equal(text.includes('PASS'), false);
});

test('GitHub, GitLab, Slack, npm and Hugging Face tokens are reported and masked', () => {
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  const tokens = [
    ['ghs_', letters, '0123456789'],
    ['ghu_', letters, '0123456789'],
    ['glpat-', 'abcdefghij0123456789'],
    ['xoxb-', '123456789012-123456789012-', letters],
    ['https://hooks.slack.com/services/', 'T0ABCDEFG/B0ABCDEFG/', letters],
    ['npm_', letters, '0123456789'],
    ['hf_', letters, 'ABCDEFGH'],
  ].map((parts) => parts.join(''));
  for (const token of tokens) {
    assert.equal(secretsIn(`const k = '${token}';`).length, 1, token.slice(0, 8));
    assert.equal(maskSecrets(`k=${token}`).includes(token), false, token.slice(0, 8));
  }
  assert.equal(secretsIn('const npm_config_registry_url_for_internal_use = 1;').length, 0);
});
