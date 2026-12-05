# TASKS.md — AI Code Reviewer

> **Working rule:** Read PLAN.md, ARCHITECTURE.md, and TASKS.md before starting each task. Only implement one logical task at a time. Do not mark a task complete until `typecheck`, `test`, and `build` all pass.

---

## Current Status

**Active phase:** Phase 7 — Public Release
**Next task:** Commit all files and push `v1.0.0` tag

---

## Phase 1 — Project Setup ✅

- [x] Initialise Node.js project (`package.json`)
- [x] Install and configure TypeScript 7.0.2
- [x] Create `tsconfig.json`
- [x] Install core dependencies (`@anthropic-ai/sdk`, `@actions/core`, `@actions/github`, `zod`, `dotenv`)
- [x] Install dev dependencies (`esbuild`, `tsx`, `vitest`, `@types/node`)
- [x] Configure esbuild build script in `package.json`
- [x] Create `src/` folder structure (`ai/`, `github/`, `review/`, `types/`)
- [x] Create `.gitignore`
- [x] Create `action.yml` with full input/output definitions
- [x] Create `.github/workflows/ci.yml` (typecheck + test + build)

## Phase 2 — Type System and Schemas ✅

- [x] Define `DiffFile` and `PRContext` types (`src/types/github.ts`)
- [x] Define `ActionInputs` Zod schema and type (`src/types/inputs.ts`)
- [x] Define `ReviewFinding`, `ReviewResult` Zod schemas and types (`src/types/review.ts`)
- [x] Define `Severity` and `Category` enums

## Phase 3 — GitHub Integration ✅

- [x] Implement `getPRContext()` with Zod payload validation (`src/github/context.ts`)
- [x] Implement `getPRDiff()` via Octokit compareCommits (`src/github/diff.ts`)
- [x] Implement SHA-based deduplication (`src/github/dedup.ts`)
- [x] Implement `getCommentableLines()` — parse unified diff to find valid line positions
- [x] Implement `publishReview()` — map findings to inline comments, post atomic review (`src/github/comments.ts`)

## Phase 4 — AI Review Engine ✅

- [x] Implement glob-based file filter with default exclusion patterns (`src/review/filter.ts`)
- [x] Implement diff chunker — split files into ≤150k-char chunks (`src/review/chunker.ts`)
- [x] Write `SYSTEM_PROMPT` and `buildPrompt()` (`src/review/prompt.ts`)
- [x] Implement Anthropic client factory (`src/ai/client.ts`)
- [x] Implement `runReview()` — multi-chunk orchestration, response parsing, Zod validation, salvage mode (`src/ai/review.ts`)

## Phase 5 — Entry Point and Orchestration ✅

- [x] Wire all modules in `src/index.ts`
- [x] Mask API key with `core.setSecret()` at startup
- [x] Validate inputs with Zod; produce clean error messages on failure
- [x] Handle skip conditions (draft PR, already reviewed, no reviewable files)
- [x] Set action outputs (`review_posted`, `findings_count`)
- [x] Top-level error handler calling `core.setFailed()`

## Phase 6 — Testing, Docs and Release Prep ✅

- [x] Write unit tests for `filter.ts` (`tests/filter.test.ts`)
- [x] Write unit tests for `chunker.ts` (`tests/chunker.test.ts`)
- [x] Write unit tests for `comments.ts` / `getCommentableLines` (`tests/comments.test.ts`)
- [x] Write unit tests for `prompt.ts` (`tests/prompt.test.ts`)
- [x] Write schema validation tests (`tests/schemas.test.ts`)
- [x] Create test fixtures (`tests/fixtures/diffs.ts`)
- [x] Create `examples/basic.yml`
- [x] Create `examples/advanced.yml`
- [x] Create `README.md`
- [x] Create `.github/workflows/release.yml` (build + GitHub Release on `v*` tag)
- [x] Fix CI/release workflows to use `actions/checkout@v4`
- [x] Confirm: `npm run typecheck` passes (✅ verified)
- [x] Confirm: `npm test` passes — 41 tests across 5 files (✅ verified)

## Phase 7 — Public Release 🔲

- [x] Run `npm run build` — `dist/index.js` produced (3.1 MB)
- [x] Update `.gitignore` to allow `dist/index.js`
- [ ] Commit all files (`dist/index.js`, docs, `.gitignore`, `README.md`, workflow fixes)
- [ ] Push commits to `origin master`
- [ ] Create and push tag: `git tag v1.0.0 && git push origin v1.0.0`
- [ ] Verify the GitHub Release is created by the release workflow
- [ ] Smoke-test the action on a real PR in a test repository
- [ ] Add `v1` floating tag: `git tag -f v1 && git push origin v1 --force`

## Phase 8 — Repository Context (Future) 🔲

- [ ] Design `context_files` input in `action.yml`
- [ ] Implement `src/review/context.ts` — read and inject repo documentation into prompts
- [ ] Update `buildPrompt()` to accept optional repository context
- [ ] Add tests for context injection
- [ ] Update README with `context_files` documentation
- [ ] Update ARCHITECTURE.md

---

## Outstanding Technical Decisions

| # | Decision | Status |
|---|----------|--------|
| 1 | Whether to auto-resolve the `v1` floating tag in the release workflow or manage it manually | Open |
| 2 | Phase 8 context injection format — inline in system prompt vs. separate user turn | Open |
