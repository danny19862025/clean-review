# CleanReview

**CodeRabbit-style bug finding, anti-vibe-code cleanup, and automated fix-and-rerun verification across 11 AI coding platforms.**

Zero external dependencies. Zero extra AI API keys. 100% local deterministic scanning and verification.

**Website:** [https://danny19862025.github.io/clean-review/](https://danny19862025.github.io/clean-review/)

---

## Why CleanReview?

If you already code with **Claude Code, Antigravity, OpenAI Codex CLI, xAI Grok CLI, Gemini CLI, Cursor, Windsurf, GitHub Copilot, OpenCode, Cline, or Roo Code**, you do not need a separate paid code-review API or a local LLM. CleanReview pairs your coding agent with a fast, deterministic Node.js CLI so you get:

1. **Human-quality, anti-vibe-code standards (Always-On):** Prevents AI-looking habits while coding — no narrating comments (`// Import modules`), no emoji clutter in logs/comments, no leftover `TODO: implement` stubs, no empty `catch {}` blocks, no unjustified `any`/`@ts-ignore`, and no hardcoded fallback secrets.
2. **CodeRabbit-style review of your change (`/review`):** Gives your agent only the changed lines, scan results, and project rules, rejects findings that do not point at a changed line, and writes a report with a summary, walkthrough, findings, and fix prompts. Then it fixes confirmed issues and **re-runs verification** (up to 3 passes).

---

## Requirements

- **Node.js 18+** (uses only Node.js built-ins — no `npm install` required)
- **Git** (optional, required only for `--diff` and `--staged`)
- Any supported AI coding agent or editor

---

## Installation

### 1. Clone the repository

```bash
git clone https://github.com/danny19862025/clean-review.git
cd clean-review
```

### 2. Install across all platforms (One Command)

```bash
node bin/clean-review.mjs install
```

Or install only the platforms you use:

```bash
# Single or combined platform targets
node bin/clean-review.mjs install --codex --grok
node bin/clean-review.mjs install --claude --antigravity --cursor
node bin/clean-review.mjs install --gemini --windsurf --copilot --opencode --cline --agents

# Install portable rules + skills inside a single git repository (for team sharing)
node bin/clean-review.mjs install --project /path/to/your-repo

# List all supported platform flags
node bin/clean-review.mjs platforms

# Uninstall globally (or pass --project /path/to/your-repo)
node bin/clean-review.mjs uninstall
```

You can also install the portable Agent Skill directly from this repository using the open Agent Skills directory at `skills/clean-review/SKILL.md`.

---

## Supported Platforms (11 Targets)

| Platform | Flag | Global Install Paths | Project Install Paths (`--project`) |
|---|---|---|---|
| **Claude Code** | `--claude` | `~/.claude/CLAUDE.md` *(managed block)*<br>`~/.claude/skills/clean-review/SKILL.md`<br>`~/.claude/commands/review.md` | `.claude/CLAUDE.md`<br>`.claude/skills/clean-review/SKILL.md`<br>`.claude/commands/review.md` |
| **Antigravity** | `--antigravity` | `~/.gemini/config/plugins/clean-review/{plugin.json, rules/AGENTS.md, skills/clean-review/SKILL.md}` | `.agents/plugins/clean-review/{plugin.json, rules/AGENTS.md, skills/clean-review/SKILL.md}` |
| **OpenAI Codex CLI** | `--codex` | `~/.codex/AGENTS.md` *(managed block)*<br>`~/.codex/skills/clean-review/SKILL.md` | `AGENTS.md`<br>`.codex/skills/clean-review/SKILL.md` |
| **xAI Grok CLI** | `--grok` | `~/.grok/GROK.md` *(managed block)*<br>`~/.grok/skills/clean-review/SKILL.md`<br>`~/.grok/commands/review.md` | `.grok/GROK.md`<br>`.grok/skills/clean-review/SKILL.md`<br>`.grok/commands/review.md` |
| **Gemini CLI** | `--gemini` | `~/.gemini/GEMINI.md` *(managed block)*<br>`~/.gemini/skills/clean-review/SKILL.md` | `GEMINI.md`<br>`.gemini/skills/clean-review/SKILL.md` |
| **Cursor** | `--cursor` | `~/.cursor/rules/clean-review.mdc`<br>`~/.cursor/skills/clean-review/SKILL.md` | `.cursor/rules/clean-review.mdc`<br>`.cursor/skills/clean-review/SKILL.md` |
| **Windsurf** | `--windsurf` | `~/.codeium/windsurf/memories/global_rules.md` *(managed block)*<br>`~/.windsurf/skills/clean-review/SKILL.md` | `.windsurf/rules/clean-review.md`<br>`.windsurf/workflows/review.md`<br>`.windsurf/skills/clean-review/SKILL.md` |
| **GitHub Copilot** | `--copilot` | `~/.copilot/copilot-instructions.md` *(managed block)*<br>`~/.copilot/skills/clean-review/SKILL.md` | `.github/copilot-instructions.md`<br>`.github/instructions/clean-review.instructions.md`<br>`.github/prompts/review.prompt.md` |
| **OpenCode** | `--opencode` | `~/.config/opencode/AGENTS.md` *(managed block)*<br>`~/.config/opencode/skills/clean-review/SKILL.md`<br>`~/.config/opencode/commands/review.md` | `AGENTS.md`<br>`.opencode/skills/clean-review/SKILL.md`<br>`.opencode/commands/review.md` |
| **Cline & Roo Code** | `--cline` | `~/Documents/Cline/Rules/clean-review.md`<br>`~/.cline/skills/clean-review/SKILL.md` | `.clinerules/clean-review.md`<br>`.roo/rules/clean-review.md`<br>`.clinerules/workflows/review.md` |
| **Open Agent Skills** | `--agents` | `~/.agents/skills/clean-review/SKILL.md` | `AGENTS.md`<br>`.agents/skills/clean-review/SKILL.md` |

> **Safe updates & removal:** Re-running `install` updates only CleanReview's files and the `<!-- clean-review:start -->...<!-- clean-review:end -->` managed block inside shared instruction files (`CLAUDE.md`, `AGENTS.md`, `GROK.md`, `GEMINI.md`, `copilot-instructions.md`, `global_rules.md`), leaving all your personal notes byte-for-byte untouched. If you already have your own `/review` command, it is kept and you get a warning.

---

## How to Use

### In Your AI Coding Agent
- **While writing code:** Always-on anti-vibe-code rules apply automatically in every session.
- **Run a CodeRabbit-style review & fix loop:** Trigger **`/review`** (Claude Code, Grok CLI, OpenCode, Windsurf, Cline, Copilot prompt) or ask your agent to `"run clean-review"` / `"review my diff and fix bugs"`. It will:
  1. Run `clean-review review` to collect the change, scan results, project rules, and learnings.
  2. Review the change in context and run `clean-review review --report`.
  3. Fix confirmed issues cleanly.
  4. Run `clean-review check --diff --strict` until checks and tests pass (up to 3 passes), then review the fixes once.
- **Report-only mode:** Ask `"run /review in report-only mode, don't edit files"`.
- **Terminal failures (optional):** with [clipcmd](https://github.com/Djain912/clipcmd) set up, say `"my last test run failed, run /review"` and your agent reads that output through clipcmd's MCP server, with no pasting. Without clipcmd, `/review` works as before.
- **Slowdown checks (optional):** with [fast-anything](https://github.com/EL4CTEO/fast-anything) installed (Node.js 24.14+), `/review` can time a command you already have before and after your change and report a measured slowdown as a finding. Ask `"run /review and check I didn't make the export slower"`. It runs your command many times, so use one that is safe to repeat. Without fast-anything, `/review` works as before.

### Directly in the Terminal

```bash
# Full project scan + run detected typecheck/lint/build/tests
clean-review check

# Strict mode: also fail on MEDIUM anti-vibe-code smells
clean-review check --strict

# Check only lines you changed (unstaged + staged + untracked)
clean-review check --diff --strict

# Check what your branch changed since it left main
clean-review check --diff=main --strict

# Scan exactly what is staged for the next commit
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

## Reviewing a Change

```bash
clean-review review                # uncommitted changes
clean-review review --diff=main    # everything on this branch
clean-review review --staged       # only what is staged
clean-review review --report       # check the answer and write the report
```

`/review` runs these for you. `review` writes `.clean-review/local/packet.md`, your agent answers in `findings.json` beside it, and `review --report` turns that into `report.md`. The `local` folder ignores itself in git.

- **Auto-discovered code guidelines:** `review` automatically reads repository rule files that apply to the changed paths — `REVIEW.md`, `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.claude/rules/**/*.md` (respecting YAML `paths:` globs), `.cursor/BUGBOT.md`, `.cursorrules`, `.cursor/rules/**/*.mdc` (`globs:`), `.windsurfrules`, `.greptile/rules.md`, `.github/copilot-instructions.md`, and `.github/instructions/**/*.instructions.md` (`applyTo:`). CleanReview's own managed blocks are stripped so it never echoes itself. Files too long to include are named so the reviewer can open them. Set `"guidelines": false` in `.clean-review/config.json` to turn this off.
- **Branch intent:** `--diff=<ref>` includes the commits between the merge base and `HEAD` in the packet so the reviewer sees *why* the branch exists.
- **Line & outside-diff check:** normal findings are rejected unless they point at a changed line (or a line next to a removed one). To flag a broken caller or impacted unchanged line outside the diff, a finding can set `"outsideDiff": true` and `"causedBy": "<changed-file>"`; the CLI verifies the file and line exist on disk and groups them under **Outside diff range**.
- **Merge risk, open questions & batch fix prompt:** optional `mergeRisk` (`MINIMAL`–`CRITICAL`) and `openQuestions` keep unverified hunches out of findings, and `report.md` includes both per-finding fix prompts and a single **Prompt for AI agents (all findings)** block.
- **Follow-up reviews:** run `review` again with the same scope after fixing. The packet lists the findings from the last report to re-check, and marks files that have not changed since.
- **Coverage:** the report and `--json` output (`notDescribed`, `notReviewed`) say which files the reviewer did not describe and which were never shown, so an incomplete review does not look like a clean one.
- **Freshness check:** if the code changed after the packet was written, the report is refused.
- **Exit code:** `1` when a `CRITICAL` or `HIGH` finding remains (`--strict` adds `MEDIUM`).

The CLI never calls an AI service. The deeper review comes from the agent you run it with.

### Project settings

Optional `.clean-review/config.json`. Unknown settings and rules are errors, so a typo cannot silently turn a check off.

```json
{
  "ignore": ["generated/", "*.pb.ts"],
  "guidelines": true,
  "rules": { "debug-leftover": "off", "async-foreach": "HIGH" },
  "instructions": [
    { "path": "src/api/**/*.{ts,tsx}", "text": "Every route must check that the user is signed in." },
    { "text": "We support Node 18, so avoid newer APIs." }
  ],
  "checks": [
    {
      "id": "no-moment",
      "pattern": "from 'moment'",
      "path": "src/**",
      "severity": "MEDIUM",
      "message": "moment is being removed",
      "fix": "Use date-fns."
    }
  ]
}
```

- **`instructions`** are shown to your agent when a matching file changes.
- **`guidelines`** (default `true`) controls automatic discovery of `REVIEW.md`, `AGENTS.md`, `CLAUDE.md`, `.claude/rules/**`, and similar repo rule files.
- **`checks`** are your own scan rules. `pattern` is a JavaScript regular expression tested on each line.
- **Paths** work like `.gitignore` and support `{a,b}` brace groups: a pattern without a slash matches at any depth.

### Learnings

When a finding is acceptable, save the reason so it is not raised again:

```bash
clean-review learn --rule unsafe-eval --path "src/sandbox/**" --reason "Input is generated at build time"
clean-review learn --reason "Rate limiting happens in the gateway"   # guidance only
clean-review learn --list
clean-review learn --remove 1a2b3c4d
```

Commit `.clean-review/learnings.json` to share them. A learning that mutes a rule needs a path, and `--match "text"` narrows it to lines containing that text. Muted findings are always counted in the output.

---

## Built-In Scan Rules

CleanReview provides first-class scanning for **JavaScript / TypeScript** (including Vue and Svelte scripts) and **Python**, plus language-agnostic secret, placeholder, emoji-comment, and file-size checks for other languages.

| Rule ID | Category | Severity | What It Catches |
|---|---|---|---|
| `hardcoded-secret` | Security | `CRITICAL` | AWS, Stripe, GitHub, GitLab, Slack, npm, Hugging Face, OpenAI/Anthropic/DeepSeek, Google keys, private keys, JWTs, DB URLs with passwords *(ignores `.env.example` & tests, including Rust `#[cfg(test)]` modules; values are masked in all output)* |
| `unsafe-eval` | Security | `CRITICAL` | `eval(`, `new Function(`, Python `eval(` / `exec(` |
| `command-injection` | Security | `CRITICAL` | `exec`/`execSync` with `${...}` interpolation or text joined with `+`; Python `subprocess.*(..., shell=True)` or `os.system(` |
| `sql-injection` | Security | `HIGH` | `query`/`execute`/`raw` calls whose SQL text is built from interpolated values *(allows `${UPPER_CASE}` constants and placeholder lists)* |
| `tls-verification-disabled` | Security | `HIGH` | `rejectUnauthorized: false`, `NODE_TLS_REJECT_UNAUTHORIZED=0`, Python `verify=False` |
| `unsafe-yaml-load` | Security | `HIGH` | PyYAML `yaml.load` without a safe loader |
| `hardcoded-fallback-secret` | Security | `HIGH` | `process.env.*SECRET* \|\| '...'` or `os.getenv("*SECRET*", "...")` |
| `unsafe-dom-xss` | Security | `HIGH` | `dangerouslySetInnerHTML=`, `.innerHTML =`, `document.write(` |
| `permissive-cors` | Security | `HIGH` | Wildcard CORS `origin: '*'` combined with `credentials: true` |
| `placeholder-stub` | Anti-Vibe | `HIGH` | `TODO: implement`, `FIXME`, `throw new Error('Not implemented')`, `raise NotImplementedError` *(except abstract methods)*, `todo!()` |
| `empty-catch` | Anti-Vibe / Bug | `HIGH` | Empty single-line or multi-line `catch {}` blocks and Python `except: pass` |
| `async-foreach` | Bug | `MEDIUM` | `forEach(async ...)`, which is never awaited |
| `mutable-default-arg` | Bug | `MEDIUM` | Python defaults such as `[]` or `{}` that are shared between calls |
| `type-escape-hatch` | Anti-Vibe | `MEDIUM` | TypeScript `: any`, `as any`, `@ts-ignore`, `@ts-nocheck`, bare `eslint-disable` |
| `ai-filler-comment` | Anti-Vibe | `MEDIUM` | Narrating comments (`// Import ...`, `# Helper function to ...`) and ASCII divider banners (`// ========`) *(comments that give a reason are kept)* |
| `emoji-in-code` | Anti-Vibe | `MEDIUM` | Decorative emojis in source comments or log calls *(ignores JSX text, Markdown, and tests)* |
| `oversized-function` | Anti-Vibe | `MEDIUM` | JS/TS or Python functions longer than 90 lines |
| `oversized-file` | Anti-Vibe | `MEDIUM` | Source files longer than 450 lines *(ignores data files and `.bak`/`.orig` backups)* |
| `debug-leftover` | Anti-Vibe | `LOW` | `debugger`, `breakpoint()`, stray `console.log(` / `print(` *(exempts CLI entrypoints & tests; scripts with a `#!` line, a Python `__main__` guard, or `sys.argv` may print)* |

The score starts at 100. Each finding takes off 25 (`CRITICAL`), 12 (`HIGH`), 4 (`MEDIUM`), or 1 (`LOW`), but Anti-Vibe findings, including `empty-catch`, take off at most 40 in total, so a score below 60 always includes security problems, bugs, or hits from your own project checks. The score does not decide pass or fail: `CRITICAL` and `HIGH` findings always fail the scan, and `MEDIUM` ones do with `--strict`.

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

If no command is found, the result is `Verify: NOT RUN` rather than a pass.

---

## Project Structure

```text
clean-review/
├── AGENTS.md                         # Repo-level cross-agent rules
├── bin/
│   └── clean-review.mjs              # CLI entrypoint
├── docs/                             # GitHub Pages reveal website (/unslop)
├── skills/
│   └── clean-review/
│       └── SKILL.md                  # Portable Agent Skills package
├── src/
│   ├── cli.mjs                       # Argument parser & command dispatcher
│   ├── globs.mjs                     # Path patterns shared by .gitignore, settings, learnings
│   ├── reporter.mjs                  # Terminal & JSON formatter
│   ├── project/                      # .clean-review settings and learnings
│   ├── review/                       # Review packet, findings check, follow-up, report
│   ├── scanner/
│   │   ├── fileCollector.mjs         # Chooses and reads the files to scan
│   │   ├── gitChanges.mjs            # Changed lines from git diff, staged content
│   │   ├── rules.mjs                 # Security & anti-vibe-code rules
│   │   ├── bugRules.mjs              # SQL, TLS, YAML, async forEach, mutable defaults
│   │   ├── commentRules.mjs          # Narrating comments and stubs
│   │   ├── customChecks.mjs          # Project checks from config.json
│   │   ├── secrets.mjs               # Secret detection and masking
│   │   ├── sizeRules.mjs             # File & function length rules (JS/TS + Python)
│   │   └── scanEngine.mjs            # Suppression handling, scoring, pass/fail gate
│   ├── verifier/
│   │   ├── stackDetector.mjs         # Multi-stack non-watch check discovery
│   │   └── verifyRunner.mjs          # Cross-platform process runner with timeout
│   └── installer/
│       ├── platforms.mjs             # Declarative registry for 11 AI coding platforms
│       └── installer.mjs             # Idempotent multi-platform installer & uninstaller
├── templates/
│   ├── rules-human-code.md           # Shared always-on rules (< 3 KB)
│   └── skill-clean-review.md         # Shared 5-phase CodeRabbit-style review skill
└── test/                             # Node built-in test suite (node --test)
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
