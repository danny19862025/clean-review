# CleanReview

**CodeRabbit-style bug finding, anti-vibe-code cleanup, and automated fix-and-rerun verification across 11 AI coding platforms.**

Zero external dependencies. Zero extra AI API keys. 100% local deterministic scanning and verification.

**Website:** [https://danny19862025.github.io/clean-review/](https://danny19862025.github.io/clean-review/)

---

## Why CleanReview?

If you already code with **Claude Code, Antigravity, OpenAI Codex CLI, xAI Grok CLI, Gemini CLI, Cursor, Windsurf, GitHub Copilot, OpenCode, Cline, or Roo Code**, you do not need a separate paid code-review API or a local LLM. CleanReview pairs your coding agent with a fast, deterministic Node.js CLI so you get:

1. **Human-quality, anti-vibe-code standards (Always-On):** Prevents AI-looking habits while coding — no narrating comments (`// Import modules`), no emoji clutter in logs/comments, no leftover `TODO: implement` stubs, no empty `catch {}` blocks, no unjustified `any`/`@ts-ignore`, and no hardcoded fallback secrets.
2. **CodeRabbit-style bug review + re-run loop (`/review`):** Scans your repo or git diff with deterministic static rules, runs your project's real typecheck/lint/build/test commands, guides the agent through a deep line-by-line bug audit, applies clean fixes, and **re-runs verification** (up to 3 passes) until everything is green.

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

> **Safe updates & removal:** Re-running `install` updates only CleanReview's files and the `<!-- clean-review:start -->...<!-- clean-review:end -->` managed block inside shared instruction files (`CLAUDE.md`, `AGENTS.md`, `GROK.md`, `GEMINI.md`, `copilot-instructions.md`, `global_rules.md`), leaving all your personal notes byte-for-byte untouched.

---

## How to Use

### In Your AI Coding Agent
- **While writing code:** Always-on anti-vibe-code rules apply automatically in every session.
- **Run a CodeRabbit-style review & fix loop:** Trigger **`/review`** (Claude Code, Grok CLI, OpenCode, Windsurf, Cline, Copilot prompt) or ask your agent to `"run clean-review"` / `"review my diff and fix bugs"`. It will:
  1. Run `clean-review check --diff --strict` (or full repo if no git diff).
  2. Audit the code for real bugs, edge cases, security flaws, and AI-looking patterns.
  3. Fix confirmed issues cleanly.
  4. Re-run `clean-review check --strict` until checks and tests pass (up to 3 passes).
- **Report-only mode:** Ask `"run /review in report-only mode, don't edit files"`.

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
├── AGENTS.md                         # Repo-level cross-agent rules
├── bin/
│   └── clean-review.mjs              # CLI entrypoint
├── docs/                             # GitHub Pages reveal website (/unslop)
├── skills/
│   └── clean-review/
│       └── SKILL.md                  # Portable Agent Skills package
├── src/
│   ├── cli.mjs                       # Argument parser & command dispatcher
│   ├── reporter.mjs                  # Terminal & JSON formatter
│   ├── scanner/
│   │   ├── fileCollector.mjs         # Repo walker, .gitignore, git --diff/--staged
│   │   ├── rules.mjs                 # Security & anti-vibe-code rules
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

## Companion Tool: DesignScout

Pair CleanReview's code review and test verification with **[DesignScout](https://github.com/danny19862025/design-scout)** (`v1.1.0`) for frontend UI craft across the same 11 AI coding platforms:

- **Live Gallery Scouting (`design-scout scout`):** Targets **11 curated galleries** including **Godly**, **[InstaLanding.ai](https://instalanding.ai)** (`/llms.txt` + `/prompts.json` single-file HTML catalog), **Awwwards**, **SiteInspire**, **Minimal Gallery**, **Mobbin**, **Lapa Ninja**, **Curated.design**, **Land-book**, **Typewolf**, and **Fonts In Use**.
- **Live DNA Extraction (`design-scout inspect <url>`):** Extracts real fonts, `:root` CSS variables, color polarity, radii, and layout structure with SSRF protection.
- **Strict UI Slop Audit (`design-scout audit ./src --strict`):** Catches purple-gradient slop, blurred orbs, emoji UI chrome, hype copy, and looping animations.

---

## License

MIT — see [LICENSE](LICENSE).
