import fs from 'node:fs';
import path from 'node:path';
import { createPathMatcher } from '../globs.mjs';

// Fallback for folders outside git. Inside a repository git lists the files itself, which also
// covers nested .gitignore files and global excludes.
export function loadGitignore(rootDir) {
  const gitignorePath = path.join(rootDir, '.gitignore');
  if (!fs.existsSync(gitignorePath)) return () => false;

  const rules = fs.readFileSync(gitignorePath, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#') && line !== '/')
    .map((line) => {
      const negated = line.startsWith('!');
      return { negated, matches: createPathMatcher(negated ? line.slice(1) : line) };
    });

  return (relPosix) => {
    let ignored = false;
    for (const rule of rules) {
      if (rule.matches(relPosix)) ignored = !rule.negated;
    }
    return ignored;
  };
}
