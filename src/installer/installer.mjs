import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ALL_PLATFORM_IDS, COMMAND_DESCRIPTION, PLATFORM_BY_ID } from './platforms.mjs';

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

// Command names such as /review are common, so a file already there may be the user's own.
function belongsToUser(action) {
  return Boolean(action.shared) && fs.existsSync(action.path) &&
    !fs.readFileSync(action.path, 'utf8').includes(COMMAND_DESCRIPTION);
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

function resolveTargets(targets) {
  const list = targets ?? ALL_PLATFORM_IDS;
  const resolved = [];
  for (const id of list) {
    const platform = PLATFORM_BY_ID.get(id);
    if (!platform) {
      throw new Error(`Unknown install target: "${id}". Valid targets: ${ALL_PLATFORM_IDS.join(', ')}`);
    }
    if (!resolved.includes(platform)) resolved.push(platform);
  }
  return resolved;
}

export function installCleanReview(options = {}) {
  const platforms = resolveTargets(options.targets);
  const projectDir = options.projectDir ? path.resolve(options.projectDir) : null;
  const homeDir = options.homeDir ? path.resolve(options.homeDir) : os.homedir();
  const binPath = options.binPath ?? path.join(PACKAGE_ROOT, 'bin', 'clean-review.mjs');

  const cliCmd = projectDir ? 'clean-review' : `node "${binPath}"`;
  const rulesText = readTemplate('rules-human-code.md');
  const skillText = readTemplate('skill-clean-review.md').replaceAll('{{CLI_CMD}}', cliCmd);

  const installedSet = new Set();
  const warnings = [];

  for (const platform of platforms) {
    const { install } = platform.plan({ homeDir, projectDir, rulesText, skillText });
    for (const action of install) {
      if (belongsToUser(action)) {
        warnings.push(`Kept your existing ${action.path}; ask your agent to "run clean-review" instead.`);
        continue;
      }
      if (action.op === 'block') {
        upsertManagedBlock(action.path, action.content);
      } else if (action.op === 'write') {
        writeFileEnsured(action.path, action.content);
      }
      installedSet.add(action.path);
    }
  }

  if (!projectDir && !options.skipLink) {
    tryNpmLink(warnings);
  }

  return { installed: [...installedSet], warnings };
}

export function uninstallCleanReview(options = {}) {
  const platforms = resolveTargets(options.targets);
  const projectDir = options.projectDir ? path.resolve(options.projectDir) : null;
  const homeDir = options.homeDir ? path.resolve(options.homeDir) : os.homedir();

  const removedSet = new Set();

  for (const platform of platforms) {
    const { uninstall } = platform.plan({ homeDir, projectDir, rulesText: '', skillText: '' });
    for (const action of uninstall) {
      if (action.op === 'block') {
        if (removeManagedBlock(action.path)) {
          removedSet.add(`${action.path} (managed block)`);
        }
      } else if (action.op === 'dir') {
        if (fs.existsSync(action.path)) {
          fs.rmSync(action.path, { recursive: true, force: true });
          removedSet.add(action.path);
        }
      } else if (action.op === 'file') {
        if (fs.existsSync(action.path) && !belongsToUser(action)) {
          fs.unlinkSync(action.path);
          removedSet.add(action.path);
        }
      }
    }
  }

  return { removed: [...removedSet] };
}
