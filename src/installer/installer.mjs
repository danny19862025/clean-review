import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TEMPLATES_DIR = path.join(PACKAGE_ROOT, 'templates');
const START_MARKER = '<!-- clean-review:start -->';
const END_MARKER = '<!-- clean-review:end -->';

function readTemplate(fileName) {
  return fs.readFileSync(path.join(TEMPLATES_DIR, fileName), 'utf8');
}

function writeFileEnsured(targetPath, content) {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, content, 'utf8');
}

function upsertManagedBlock(filePath, blockBody) {
  const inner = `${START_MARKER}\n${blockBody.trimEnd()}\n${END_MARKER}`;
  if (!fs.existsSync(filePath)) {
    writeFileEnsured(filePath, `${inner}\n`);
    return;
  }

  const existing = fs.readFileSync(filePath, 'utf8');
  const startIdx = existing.indexOf(START_MARKER);
  const endIdx = existing.indexOf(END_MARKER);

  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    const updated =
      existing.slice(0, startIdx) +
      inner +
      existing.slice(endIdx + END_MARKER.length);
    fs.writeFileSync(filePath, updated, 'utf8');
    return;
  }

  const eol = existing.includes('\r\n') ? '\r\n' : '\n';
  const sep = existing.length === 0 ? '' : existing.endsWith('\n') ? eol : `${eol}${eol}`;
  fs.writeFileSync(filePath, `${existing}${sep}${inner}${eol}`, 'utf8');
}

function removeManagedBlock(filePath) {
  if (!fs.existsSync(filePath)) return false;

  const existing = fs.readFileSync(filePath, 'utf8');
  const startIdx = existing.indexOf(START_MARKER);
  const endIdx = existing.indexOf(END_MARKER);
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) return false;

  const before = existing.slice(0, startIdx).replace(/\r?\n\r?\n?$/, '');
  const after = existing.slice(endIdx + END_MARKER.length).replace(/^\r?\n/, '');

  let remaining;
  if (before && after) {
    remaining = `${before}\n\n${after}`;
  } else if (before) {
    remaining = `${before}\n`;
  } else {
    remaining = after;
  }

  if (!remaining.trim()) {
    fs.unlinkSync(filePath);
  } else {
    fs.writeFileSync(filePath, remaining, 'utf8');
  }
  return true;
}

function buildSlashCommandContent(skillBody) {
  const withoutFrontmatter = skillBody.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n*/, '');
  return [
    '---',
    'description: Run CodeRabbit-style bug audit, anti-vibe-code cleanup, and re-run verification loop',
    '---',
    '',
    withoutFrontmatter.trimStart(),
  ].join('\n');
}

function installAntigravity(pluginRoot, rulesText, skillText, installed) {
  const pluginJsonPath = path.join(pluginRoot, 'plugin.json');
  const rulesPath = path.join(pluginRoot, 'rules', 'AGENTS.md');
  const skillPath = path.join(pluginRoot, 'skills', 'clean-review', 'SKILL.md');

  writeFileEnsured(
    pluginJsonPath,
    `${JSON.stringify(
      {
        name: 'clean-review',
        description: 'Anti-vibe-code engineering rules and CodeRabbit-style bug review + re-run skill',
      },
      null,
      2
    )}\n`
  );
  writeFileEnsured(rulesPath, rulesText);
  writeFileEnsured(skillPath, skillText);

  installed.push(pluginJsonPath, rulesPath, skillPath);
}

function installClaude(claudeRoot, rulesText, skillText, installed) {
  const claudeMdPath = path.join(claudeRoot, 'CLAUDE.md');
  const skillPath = path.join(claudeRoot, 'skills', 'clean-review', 'SKILL.md');
  const commandPath = path.join(claudeRoot, 'commands', 'review.md');

  upsertManagedBlock(claudeMdPath, rulesText);
  writeFileEnsured(skillPath, skillText);
  writeFileEnsured(commandPath, buildSlashCommandContent(skillText));

  installed.push(claudeMdPath, skillPath, commandPath);
}

function tryNpmLink(warnings) {
  try {
    if (process.platform === 'win32') {
      execFileSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npm', 'link'], {
        cwd: PACKAGE_ROOT,
        stdio: 'ignore',
      });
    } else {
      execFileSync('npm', ['link'], { cwd: PACKAGE_ROOT, stdio: 'ignore' });
    }
  } catch {
    warnings.push('Could not run `npm link` globally; installed skills still work via direct Node path.');
  }
}

export function installCleanReview(options = {}) {
  const targets = options.targets ?? ['claude', 'antigravity'];
  const projectDir = options.projectDir ? path.resolve(options.projectDir) : null;
  const homeDir = options.homeDir ? path.resolve(options.homeDir) : os.homedir();
  const binPath = options.binPath ?? path.join(PACKAGE_ROOT, 'bin', 'clean-review.mjs');

  const cliCmd = projectDir ? 'clean-review' : `node "${binPath}"`;
  const rulesText = readTemplate('rules-human-code.md');
  const skillText = readTemplate('skill-clean-review.md').replaceAll('{{CLI_CMD}}', cliCmd);

  const installed = [];
  const warnings = [];

  if (targets.includes('antigravity')) {
    const agyPluginRoot = projectDir
      ? path.join(projectDir, '.agents', 'plugins', 'clean-review')
      : path.join(homeDir, '.gemini', 'config', 'plugins', 'clean-review');
    installAntigravity(agyPluginRoot, rulesText, skillText, installed);
  }

  if (targets.includes('claude')) {
    const claudeRoot = projectDir
      ? path.join(projectDir, '.claude')
      : path.join(homeDir, '.claude');
    installClaude(claudeRoot, rulesText, skillText, installed);
  }

  if (!projectDir && !options.skipLink) {
    tryNpmLink(warnings);
  }

  return { installed, warnings };
}

export function uninstallCleanReview(options = {}) {
  const targets = options.targets ?? ['claude', 'antigravity'];
  const projectDir = options.projectDir ? path.resolve(options.projectDir) : null;
  const homeDir = options.homeDir ? path.resolve(options.homeDir) : os.homedir();
  const removed = [];

  if (targets.includes('antigravity')) {
    const agyPluginRoot = projectDir
      ? path.join(projectDir, '.agents', 'plugins', 'clean-review')
      : path.join(homeDir, '.gemini', 'config', 'plugins', 'clean-review');
    if (fs.existsSync(agyPluginRoot)) {
      fs.rmSync(agyPluginRoot, { recursive: true, force: true });
      removed.push(agyPluginRoot);
    }
  }

  if (targets.includes('claude')) {
    const claudeRoot = projectDir
      ? path.join(projectDir, '.claude')
      : path.join(homeDir, '.claude');

    const claudeMdPath = path.join(claudeRoot, 'CLAUDE.md');
    if (removeManagedBlock(claudeMdPath)) {
      removed.push(`${claudeMdPath} (managed block)`);
    }

    const skillDir = path.join(claudeRoot, 'skills', 'clean-review');
    if (fs.existsSync(skillDir)) {
      fs.rmSync(skillDir, { recursive: true, force: true });
      removed.push(skillDir);
    }

    const commandPath = path.join(claudeRoot, 'commands', 'review.md');
    if (fs.existsSync(commandPath)) {
      fs.unlinkSync(commandPath);
      removed.push(commandPath);
    }
  }

  return { removed };
}
