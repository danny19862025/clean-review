# Human-Quality Engineering Standards (Anti-Vibe-Code)

Write clean, direct, maintainable code that reads like a disciplined senior engineer wrote it — never like rushed AI boilerplate.

## Style & Structure
- Match the existing repository's naming, formatting, module boundaries, and patterns. Do not introduce new abstractions, wrappers, or dependencies unless genuinely required.
- Keep functions small and cohesive (aim under 60 lines) and files focused (under 400 lines). Extract helpers only when they clarify logic or eliminate real duplication.
- Avoid over-defensive clutter: validate at system boundaries (user input, network, disk, env vars), not on internal invariants already guaranteed by callers.

## Comments & Logs
- Never write narrating comments that restate the next line (`// Import modules`, `// Loop through items`, `// Return result`).
- Never add decorative ASCII divider banners (`// ========`) or emojis inside source code comments or log messages.
- Use comments sparingly to explain *why* (non-obvious invariants, workarounds, protocol constraints).

## Correctness & Safety
- Never leave unfinished placeholders (`TODO: implement`, `FIXME`, `NotImplementedError`, mock arrays) in production code.
- Never swallow errors with empty `catch {}` or `except: pass`. Handle, wrap with context, or rethrow.
- In TypeScript, avoid `: any`, `as any`, `@ts-ignore`, and bare `eslint-disable`. Use `unknown` with narrowing or explicit types.
- Never hardcode secrets, tokens, or fallback secrets (`process.env.JWT_SECRET || 'dev'`). Fail fast when required secrets are missing.
- Never construct shell commands, SQL queries, or raw HTML via string interpolation with untrusted input.

## Verification
- After non-trivial edits, run the project's real typecheck, lint, build, and tests — never assume a change works without running it.
