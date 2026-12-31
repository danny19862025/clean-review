import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { PROJECT_DIR, readJsonFile, writeJsonFile } from '../project/jsonFile.mjs';

export function workspacePaths(rootDir) {
  const dir = path.join(rootDir, PROJECT_DIR, 'local');
  return {
    dir,
    packet: path.join(dir, 'packet.md'),
    findings: path.join(dir, 'findings.json'),
    report: path.join(dir, 'report.md'),
    session: path.join(dir, 'session.json'),
  };
}

// Project settings are left out so saving a learning does not invalidate a review in progress.
export function fingerprint(changes) {
  const reviewed = [...changes.values()]
    .filter((change) => !change.path.startsWith(`${PROJECT_DIR}/`))
    .map(({ path: file, status, rows }) => [file, status, rows]);
  return createHash('sha256').update(JSON.stringify(reviewed)).digest('hex');
}

export function startSession(rootDir, packet, session) {
  const paths = workspacePaths(rootDir);
  fs.mkdirSync(paths.dir, { recursive: true });
  fs.writeFileSync(path.join(paths.dir, '.gitignore'), '*\n');
  for (const stale of [paths.findings, paths.report]) fs.rmSync(stale, { force: true });
  fs.writeFileSync(paths.packet, packet, 'utf8');
  saveSession(rootDir, session);
  return paths;
}

export function readSession(rootDir) {
  return readJsonFile(workspacePaths(rootDir).session);
}

export function saveSession(rootDir, session) {
  writeJsonFile(workspacePaths(rootDir).session, session);
}

export function loadSession(rootDir) {
  const session = readSession(rootDir);
  if (!session) throw new Error('No review in progress; run "clean-review review" first.');
  return session;
}
