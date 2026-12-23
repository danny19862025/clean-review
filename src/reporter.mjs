import { maskSecrets } from './scanner/secrets.mjs';

const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  green: '\x1b[32m',
  cyan: '\x1b[36m',
};

const SEVERITY_ORDER = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

function paint(text, code, useColor) {
  return useColor ? `${code}${text}${ANSI.reset}` : text;
}

function severityColor(sev) {
  if (sev === 'CRITICAL' || sev === 'HIGH') return ANSI.red;
  if (sev === 'MEDIUM') return ANSI.yellow;
  return ANSI.cyan;
}

function formatScanSection(scan, useColor) {
  const lines = [];
  const status = scan.passed
    ? paint('PASS', ANSI.green, useColor)
    : paint('FAIL', ANSI.red, useColor);

  lines.push(
    `${paint('Scan:', ANSI.bold, useColor)} ${status} | Score: ${scan.score}/100 | ` +
    `Files: ${scan.filesScanned} | ` +
    `CRITICAL:${scan.counts.CRITICAL} HIGH:${scan.counts.HIGH} MEDIUM:${scan.counts.MEDIUM} LOW:${scan.counts.LOW}`
  );

  if (scan.muted?.length > 0) {
    lines.push(`  ${scan.muted.length} muted by learnings (clean-review learn --list)`);
  }

  if (scan.filesScanned === 0) {
    lines.push('  No files to scan.');
    return lines;
  }
  if (scan.findings.length === 0) {
    lines.push('  No anti-vibe-code or static security issues detected.');
    return lines;
  }

  for (const sev of SEVERITY_ORDER) {
    const group = scan.findings.filter((f) => f.severity === sev);
    if (group.length === 0) continue;
    lines.push('');
    lines.push(paint(`  [${sev}] (${group.length})`, severityColor(sev), useColor));
    for (const f of group) {
      lines.push(`    ${f.file}:${f.line} (${f.ruleId}) - ${f.message}`);
      if (f.snippet) {
        lines.push(paint(`      > ${f.snippet}`, ANSI.dim, useColor));
      }
      lines.push(`      Fix: ${f.fixHint}`);
    }
  }

  return lines;
}

function formatVerifySection(verify, useColor) {
  if (verify.checks.length === 0) {
    return [
      `${paint('Verify:', ANSI.bold, useColor)} ${paint('NOT RUN', ANSI.yellow, useColor)}`,
      '  No runnable typecheck, lint, build, or test command was found, so nothing was verified.',
    ];
  }

  const lines = [];
  const status = verify.passed
    ? paint('PASS', ANSI.green, useColor)
    : paint('FAIL', ANSI.red, useColor);

  lines.push(`${paint('Verify:', ANSI.bold, useColor)} ${status} (${verify.checks.length} checks)`);
  for (const check of verify.checks) {
    const mark = check.passed
      ? paint('PASS', ANSI.green, useColor)
      : paint(check.timedOut ? 'TIMEOUT' : 'FAIL', ANSI.red, useColor);
    lines.push(`  [${mark}] ${check.name} (${check.command}) - ${check.durationMs}ms`);
    if (!check.passed && check.outputTail) {
      for (const outLine of check.outputTail.split(/\r?\n/)) {
        lines.push(`    ${outLine}`);
      }
    }
  }

  return lines;
}

// Test and build output can echo credentials from the environment.
function maskCheckOutput(result) {
  if (!result.verify) return result;
  const checks = result.verify.checks.map((check) =>
    check.outputTail ? { ...check, outputTail: maskSecrets(check.outputTail) } : check);
  return { ...result, verify: { ...result.verify, checks } };
}

export function formatReport(rawResult, options = {}) {
  const result = maskCheckOutput(rawResult);
  if (options.json) {
    return `${JSON.stringify(result, null, 2)}\n`;
  }

  const useColor = options.color ?? (Boolean(process.stdout.isTTY) && !process.env.NO_COLOR);
  const lines = [];

  if (result.scan) {
    lines.push(...formatScanSection(result.scan, useColor));
  }
  if (result.verify) {
    if (lines.length > 0) lines.push('');
    lines.push(...formatVerifySection(result.verify, useColor));
  }

  return `${lines.join('\n')}\n`;
}
