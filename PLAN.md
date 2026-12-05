# PLAN.md — AI Code Reviewer

## Project Overview

An open-source, reusable GitHub Action that automatically reviews pull requests using the Claude API. Each consuming repository supplies its own Anthropic API key and pays for its own API usage. No hosted backend, no database, no frontend.

**Repository:** https://github.com/Soupraa/ai-code-reviewer

---

## Objectives

1. Provide actionable, automated code review on every PR — bugs, security issues, performance problems, edge cases, error handling, code quality, regressions.
2. Be trivially easy to adopt: one `uses:` line in a workflow file.
3. Run entirely within GitHub Actions with no external infrastructure.
4. Keep costs low through efficient diff-based review and sensible defaults.
5. Be safe by design: API keys never logged, duplicate reviews prevented.

---

## Core Requirements

| # | Requirement |
|---|-------------|
| 1 | Trigger on `pull_request` events (opened, reopened, synchronize) |
| 2 | Retrieve PR diff via Octokit (compare commits) |
| 3 | Filter out irrelevant files (lockfiles, generated files, binaries, oversized diffs) |
| 4 | Send diff to Claude and receive structured `ReviewResult` JSON |
| 5 | Validate all Claude responses with Zod |
| 6 | Post inline comments on changed lines |
| 7 | Post an overall review summary (with overflow findings for lines not in diff) |
| 8 | Skip draft PRs by default (configurable) |
| 9 | Deduplicate reviews — skip if the same commit SHA was already reviewed |
| 10 | Chunk large diffs to stay within Claude's context window |
| 11 | Bundle to a single `dist/index.js` for fast cold starts |
| 12 | Fully configurable: model, token limits, file exclusions, size limits |

---

## Technology Stack

- **Runtime:** Node.js 20
- **Language:** TypeScript 7.0.2
- **Bundler:** esbuild (output: `dist/index.js`)
- **AI:** `@anthropic-ai/sdk`
- **GitHub:** `@actions/core`, `@actions/github` (Octokit)
- **Validation:** Zod
- **Testing:** Vitest
- **Dev tools:** tsx, dotenv

---

## Development Phases

### Phase 1 — Project Setup ✅
Initialise the repository, install dependencies, configure TypeScript and esbuild, establish folder structure, configure CI.

**Deliverables:** `package.json`, `tsconfig.json`, `src/` folder structure, `.github/workflows/ci.yml`, `.gitignore`, `action.yml` skeleton.

### Phase 2 — Type System and Schemas ✅
Define shared types and Zod schemas for GitHub payloads, action inputs, and review findings.

**Deliverables:** `src/types/github.ts`, `src/types/inputs.ts`, `src/types/review.ts`.

### Phase 3 — GitHub Integration ✅
Implement diff retrieval, PR context extraction, deduplication, and review publishing.

**Deliverables:** `src/github/context.ts`, `src/github/diff.ts`, `src/github/dedup.ts`, `src/github/comments.ts`.

### Phase 4 — AI Review Engine ✅
Implement prompt construction, diff chunking, Claude API client, and response parsing.

**Deliverables:** `src/ai/client.ts`, `src/ai/review.ts`, `src/review/prompt.ts`, `src/review/chunker.ts`, `src/review/filter.ts`.

### Phase 5 — Entry Point and Orchestration ✅
Wire all modules together in `src/index.ts`. Handle input validation, error handling, logging, and action outputs.

**Deliverables:** `src/index.ts`, complete end-to-end flow.

### Phase 6 — Testing, Docs and Release Prep ✅
Write unit tests for all core modules. Create README, example workflows, and release pipeline.

**Deliverables:** `tests/` (41 tests passing), `README.md`, `examples/basic.yml`, `examples/advanced.yml`, `.github/workflows/release.yml`.

### Phase 7 — Public Release 🔲
Build `dist/index.js`, commit it, push to remote, tag `v1.0.0`, create GitHub Release.

**Deliverables:** committed `dist/index.js`, `v1.0.0` tag, published GitHub Release.

### Phase 8 — Repository Context (Future) 🔲
Allow Claude to understand repo-specific conventions by injecting relevant documentation into the review prompt.

**Deliverables:** `src/review/context.ts`, updated prompt builder, new `context_files` input in `action.yml`.

---

## Definition of Done (per phase)

- All intended source files exist and implement the described functionality.
- `npm run typecheck` passes with zero errors.
- `npm test` passes with zero failures.
- `npm run build` produces `dist/index.js`.
- TASKS.md updated to reflect completed work.

---

## Future Improvements

- **Repository context injection** (Phase 8): inject README, coding standards, architecture docs.
- **Severity filtering input**: let users configure minimum severity threshold.
- **PR size warning**: comment when diff is too large to fully review.
- **Review re-trigger**: allow forcing a fresh review (e.g. via PR comment command).
- **Multi-language prompt tuning**: language-specific review hints.
- **Telemetry / cost reporting**: optional output of token usage per review.
