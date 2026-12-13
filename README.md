# CleanReview

**CodeRabbit-style bug finding, anti-vibe-code cleanup, and automated fix-and-rerun verification for Claude Code and Antigravity.**

Zero external dependencies. Zero extra AI API keys. 100% local deterministic scanning and verification.

---

## Why CleanReview?

If you already use **Claude Code** or **Antigravity**, you do not need a separate paid code-review API or a local LLM. CleanReview pairs those agents with a fast, deterministic Node.js CLI so you get:

1. **Human-quality, anti-vibe-code standards (Always-On):** Prevents AI-looking habits while coding — no narrating comments (`// Import modules`), no emoji clutter in logs/comments, no leftover `TODO: implement` stubs, no empty `catch {}` blocks, no unjustified `any`/`@ts-ignore`, and no hardcoded fallback secrets.
2. **CodeRabbit-style bug review + re-run loop (`/review`):** Scans your repo or git diff with deterministic static rules, runs your project's real typecheck/lint/build/test commands, guides the agent through a deep line-by-line bug audit, applies clean fixes, and **re-runs verification** (up to 3 passes) until everything is green.

---

## Requirements

- **Node.js 18+** (uses only Node.js built-ins — no `npm install` required)
- **Git** (optional, required only for `--diff` and `--staged`)
- **Claude Code** and/or **Antigravity**

---

## Installation

### 1. Clone the repository

```bash
git clone https://github.com/danny19862025/clean-review.git
cd clean-review
```

### 2. Install into Claude Code and Antigravity (One Command)

```bash
node bin/clean-review.mjs install
```

What this installs:

| Tool | Installed Files | What It Enables |
|---|---|---|
| **Antigravity** | `~/.gemini/config/plugins/clean-review/plugin.json`<br>`~/.gemini/config/plugins/clean-review/rules/AGENTS.md`<br>`~/.gemini/config/plugins/clean-review/skills/clean-review/SKILL.md` | Always-on anti-vibe-code rules + the `clean-review` review/fix/re-run skill (toggleable in Antigravity Plugins settings). |
| **Claude Code** | `~/.claude/CLAUDE.md` *(managed block only)*<br>`~/.claude/skills/clean-review/SKILL.md`<br>`~/.claude/commands/review.md` | Always-on anti-vibe-code rules (never touches your existing `CLAUDE.md` content) + the `/review` slash command and skill. |
| **Terminal CLI** | Global `clean-review` command (best-effort `npm link`) | Run `clean-review` directly from any folder. |

> **Safe updates & removal:** Re-running `install` updates only CleanReview's files and the `<!-- clean-review:start -->...<!-- clean-review:end -->` block inside `CLAUDE.md`, leaving all your other notes untouched.

### Optional Install Targets

```bash
# Install for Claude Code only
node bin/clean-review.mjs install --claude

# Install for Antigravity only
node bin/clean-review.mjs install --antigravity

# Install portable copy inside a single git repo (for team sharing)
node bin/clean-review.mjs install --project /path/to/your-repo

# Uninstall globally (or pass --project /path/to/your-repo)
node bin/clean-review.mjs uninstall
```

---

## How to Use

### In Claude Code
- **While writing code:** The rules in `~/.claude/CLAUDE.md` are active automatically in every session.
- **Run a CodeRabbit-style review & fix loop:** Type **`/review`** (or ask Claude Code to review your changes/project). It will:
  1. Run `clean-review check --diff --strict` (or full repo if no git diff).
  2. Audit the code for real bugs, edge cases, security flaws, and AI-looking patterns.
  3. Fix confirmed issues cleanly.
  4. Re-run `clean-review check --strict` until checks and tests pass (up to 3 passes).
- **Report-only mode:** Ask `"run /review in report-only mode, don't edit files"`.

### In Antigravity
- Start a new conversation (ensure `clean-review` is enabled in your Plugins settings).
- Always-on anti-vibe-code rules apply automatically while coding.
- Ask Antigravity to `"review this project"`, `"find bugs and fix them"`, or `"run clean-review"` to trigger the full 5-phase review and re-run verification loop.

### Directly in the Terminal

```bash
# Full project scan + run detected typecheck/lint/build/tests
clean-review check

# Strict mode: also fail on MEDIUM anti-vibe-code smells
clean-review check --strict

# Check only git-changed files (unstaged + staged + untracked)
clean-review check --diff --strict

# Check diff against a specific branch or commit
clean-review check --diff=main --strict

# Scan staged files only
clean-review scan --staged

# Run only project verification checks with a custom timeout (seconds)
clean-review verify --timeout 180

# Machine-readable JSON output
clean-review check --json
```

**Exit codes:**
- `0` — Passed (`scan` + `verify` clean).
- `1` — Failed (default: any `CRITICAL`/`HIGH` finding or failed verify check; `--strict`: also fails on `MEDIUM`).
- `2` — Invalid CLI flags or usage.

---

## Built-In Scan Rules

CleanReview provides first-class scanning for **JavaScript / TypeScript** and **Python**, plus language-agnostic secret, placeholder, emoji-comment, and file-size checks for other languages.

| Rule ID | Category | Severity | What It Catches |
|---|---|---|---|
| `hardcoded-secret` | Security | `CRITICAL` | AWS, Stripe, GitHub, OpenAI/Anthropic/DeepSeek, Google keys, private keys, JWTs, DB URLs with passwords *(ignores `.env.example` & tests)* |
| `unsafe-eval` | Security | `CRITICAL` | `eval(`, `new Function(`, Python `eval(` / `exec(` |
| `command-injection` | Security | `CRITICAL` | `exec`/`execSync` with `${...}` interpolation; Python `subprocess.*(..., shell=True)` or `os.system(` |
| `hardcoded-fallback-secret` | Security | `HIGH` | `process.env.*SECRET* \|\| '...'` or `os.getenv("*SECRET*", "...")` |
| `unsafe-dom-xss` | Security | `HIGH` | `dangerouslySetInnerHTML=`, `.innerHTML =`, `document.write(` |
| `permissive-cors` | Security | `HIGH` | Wildcard CORS `origin: '*'` combined with `credentials: true` |
| `placeholder-stub` | Anti-Vibe | `HIGH` | `TODO: implement`, `FIXME`, `throw new Error('Not implemented')`, `raise NotImplementedError`, `todo!()` |
| `empty-catch` | Anti-Vibe / Bug | `HIGH` | Empty single-line or multi-line `catch {}` blocks and Python `except: pass` |
| `type-escape-hatch` | Anti-Vibe | `MEDIUM` | TypeScript `: any`, `as any`, `@ts-ignore`, `@ts-nocheck`, bare `eslint-disable` |
| `ai-filler-comment` | Anti-Vibe | `MEDIUM` | Narrating comments (`// Import ...`, `# Helper function to ...`) and ASCII divider banners (`// ========`) |
| `emoji-in-code` | Anti-Vibe | `MEDIUM` | Decorative emojis in source comments or log calls *(ignores JSX text, Markdown, and tests)* |
| `oversized-function` | Anti-Vibe | `MEDIUM` | JS/TS or Python functions longer than 90 lines |
| `oversized-file` | Anti-Vibe | `MEDIUM` | Source files longer than 450 lines |
| `debug-leftover` | Anti-Vibe | `LOW` | `debugger`, `breakpoint()`, stray `console.log(` / `print(` *(exempts CLI entrypoints & tests)* |

### Inline Suppressions

When a flagged line is genuinely intentional, suppress only that specific rule:

```js
// clean-review-ignore-next-line unsafe-eval
const fn = new Function('return 42');
```

```python
# clean-review-ignore-next-line command-injection
subprocess.run("echo ok", shell=True)
```

To skip an entire file, add `// clean-review-ignore-file` (or `# clean-review-ignore-file`) within the first 5 lines.

---

## Automatic Project Verification (`verify`)

`clean-review verify` auto-detects runnable, non-watch checks for your stack with `CI=true` and timeout protection (default 120s per command):

- **Node.js / TypeScript:** `typecheck` (or `npx --no-install tsc --noEmit`), `lint`, `build`, `test` (automatically adds `-- --run` for Vitest and `-- --watchAll=false` for Jest/CRA; skips watch/dev scripts and placeholder `no test specified` scripts).
- **Python:** `ruff check .`, `mypy .`, `pytest -q` (runs only tools installed in `PATH`).
- **Go:** `go vet ./...`, `go test ./...`.
- **Rust:** `cargo check`, `cargo test`.

---

## Project Structure

```text
clean-review/
├── bin/
│   └── clean-review.mjs          # CLI entrypoint
├── src/
│   ├── cli.mjs                   # Argument parser & command dispatcher
│   ├── reporter.mjs              # Terminal & JSON formatter
│   ├── scanner/
│   │   ├── fileCollector.mjs     # Repo walker, .gitignore, git --diff/--staged
│   │   ├── rules.mjs             # Security & anti-vibe-code rules
│   │   ├── sizeRules.mjs         # File & function length rules (JS/TS + Python)
│   │   └── scanEngine.mjs        # Suppression handling, scoring, pass/fail gate
│   ├── verifier/
│   │   ├── stackDetector.mjs     # Multi-stack non-watch check discovery
│   │   └── verifyRunner.mjs      # Cross-platform process runner with timeout
│   └── installer/
│       └── installer.mjs         # Idempotent Claude Code & Antigravity installer
├── templates/
│   ├── rules-human-code.md       # Shared always-on rules (< 3 KB)
│   └── skill-clean-review.md     # Shared 5-phase CodeRabbit-style review skill
└── test/                         # Node built-in test suite (node --test)
```

---

## Development & Self-Check

Run the test suite and verify CleanReview against its own strict rules:

```bash
npm test
node bin/clean-review.mjs check --strict
```

---

## License

MIT — see [LICENSE](LICENSE).
