---
name: clean-review
description: >-
  CodeRabbit-style code review, anti-vibe-code cleanup, bug fixing, and
  automated re-run verification loop. Use when the user asks to review code,
  find bugs, check a project, remove AI-looking code, or run /review.
---

# CleanReview — CodeRabbit-Style Review & Fix-Rerun Loop

Use this workflow to audit a project or git diff for real bugs and AI-looking ("vibe code") smells, fix confirmed issues cleanly, and re-run verification until everything passes.

## Phase 1: Determine Scope & Mode
1. Check whether the user wants:
   - **Diff review (default in a git repo with changes):** inspect `git status` and `git diff` (staged + unstaged).
   - **Full project review:** when the user asks to check the whole project or there is no git diff.
2. Check whether the user asked for **report-only** ("just review, don't edit"). Default is **review + fix + re-run**.

## Phase 2: Run the Deterministic Gate
Run the local zero-API-key checker first to capture real static findings and real typecheck/lint/build/test results:
- For recent changes in a git repo:
  ```bash
  clean-review check --diff --strict
  ```
- For a full project scan:
  ```bash
  clean-review check --strict
  ```

Read the full output before touching any files.

## Phase 3: Deep CodeRabbit-Style Audit
Read the changed or flagged files in full surrounding context and hunt for high-confidence real issues that static checks miss:
- **Bugs & Logic:** null/undefined dereferences, off-by-one errors, inverted conditions, stale closures/state desync, unhandled promise rejections, race conditions, resource leaks.
- **Security:** injection (SQL/NoSQL/command/XSS), auth/authorization bypass, permissive CORS with credentials, path traversal, unvalidated external input, leaked secrets.
- **Anti-Vibe-Code Cleanup:** unnecessary wrapper layers, duplicated blocks, narrating filler comments, decorative banners/emojis in logs, dead code, overly broad `any` casts, inconsistent style vs the rest of the repo.

**Strict signal rule:** Only report or fix concrete issues backed by exact `file:line` evidence and real impact. Skip speculative guesses and trivial formatting nitpicks.

## Phase 4: Fix & De-Slop (Skip if Report-Only)
1. Fix confirmed bugs cleanly with minimal, idiomatic edits matching the repo's conventions.
2. Clean up flagged AI-slop smells so the code reads like disciplined human-authored engineering.
3. Add or update unit tests when fixing non-trivial logic bugs.
4. Only use `// clean-review-ignore-next-line <rule-id>` (or `# ...` in Python) for rare, genuinely intentional exceptions.

## Phase 5: Re-Run & Verify Loop (Max 3 Passes)
1. Re-run the exact same `clean-review check --strict` command (with `--diff` if diff-scoped).
2. If any test, build, typecheck, linter, or `CRITICAL`/`HIGH`/`MEDIUM` scan rule fails:
   - Diagnose the root cause (never weaken tests or suppress real bugs to force green).
   - Apply the fix and re-run, up to **3 passes total**.
3. If still blocked after 3 passes, stop and report the exact failing output and blocker clearly.

## Final Output Format
Present a concise CodeRabbit-style summary:
- **Bugs Found & Fixed** (with `file:line` and root cause)
- **AI-Slop / Code Quality Cleaned**
- **Verification Results** (exact scan score + every build/lint/typecheck/test command run and pass/fail status)
- **Remaining Items** (anything requiring user decision or manual action)
