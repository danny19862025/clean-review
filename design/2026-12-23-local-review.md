# Local review: design and build plan

Status: approved 2026-12-23. Scope: local review only.

## Intent
Give people CodeRabbit-style reviews of a change using the coding agent they already have, with no API key and no runtime dependencies.

**Non-goals:** GitHub workflow, posting to pull requests, dashboard, chat bot, issue-tracker links.
**Anti-goals:** reporting problems the change did not introduce; printing secrets; touching files the tool did not write.

## Approaches considered
1. **Agent reviews, CLI checks its answers (chosen).** The CLI prepares the change and rejects findings that do not point at changed lines. Deterministic where it can be, no key needed.
2. **CLI calls an LLM itself.** One command, but needs a key, billing and a provider choice.
3. **Skill text only.** Cheapest, but nothing stops invented line numbers.

## Behaviour
- `--diff[=ref]` compares the working tree with the merge base of `ref` and `HEAD`. Only findings overlapping changed lines are reported. Size findings are reported only when the change crosses the limit.
- `--staged` scans the content in the git index.
- Git repositories are listed with git itself; the built-in `.gitignore` matcher is the fallback outside git.
- Secrets are masked in findings, check output, review packets and reports. Placeholder words count only inside the matched value.
- Install and uninstall leave a `/review` command alone unless clean-review wrote it.
- Zero verification checks is shown as "NOT RUN".
- `review` writes `.clean-review/local/packet.md` (self-ignored by git). The agent writes `findings.json` beside it. `review --report` validates against the same scope, refuses if the code moved, and writes `report.md`.
- `.clean-review/config.json`: `ignore`, `rules`, `instructions`, `checks`. Unknown keys and bad patterns are errors.
- `.clean-review/learnings.json`: a learning with a rule and path mutes matching findings and the count is always shown; one without a rule is guidance for the agent.

## Files
| File | Responsibility |
|---|---|
| `src/scanner/gitChanges.mjs` | Scope resolution and patch parsing |
| `src/scanner/gitignore.mjs`, `src/globs.mjs` | Non-git ignore fallback; glob matching |
| `src/scanner/secrets.mjs`, `finding.mjs`, `codeText.mjs` | Masking; finding shape; string/comment stripping |
| `src/scanner/commentRules.mjs`, `bugRules.mjs`, `customChecks.mjs` | Comment and stub rules; new bug rules; project checks |
| `src/project/config.mjs`, `learnings.mjs` | Project settings and learnings |
| `src/review/*.mjs` | Packet, findings validation, report, command |

## Build order
1. Changes and file listing. 2. Masking, installer, verify. 3. Rules. 4. Settings and learnings. 5. Review. 6. Skill, README, version.
Each step starts with failing tests and ends with `npm test`; the last also runs `check --strict` and a real review of this branch.

## Review focus
- File names with spaces, quotes or non-ASCII characters are reviewed, not skipped.
- Deleting the body of a `catch` reports the now-empty block.
- Staged files deleted from the working tree are still scanned.
- A code fence inside reviewed code cannot break out of the packet.
- Code edited between packet and report is refused, not silently misaligned.
