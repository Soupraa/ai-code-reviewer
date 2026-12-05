# ARCHITECTURE.md — AI Code Reviewer

## System Overview

A GitHub Action that runs entirely within GitHub Actions infrastructure. On each `pull_request` event the action fetches the PR diff, filters it, sends relevant chunks to Claude, validates the response, and posts inline comments plus a summary back to the PR.

No hosted backend. No database. No external state beyond the GitHub PR itself (used for deduplication via hidden HTML markers in review bodies).

---

## High-Level Architecture

```mermaid
graph TD
    GH[GitHub PR Event] -->|webhook| Actions[GitHub Actions Runner]
    Actions --> Entry[src/index.ts\nEntry Point]

    Entry --> Context[github/context.ts\nPR Context]
    Entry --> Dedup[github/dedup.ts\nDeduplication Check]
    Entry --> Diff[github/diff.ts\nFetch Diff]

    Diff --> Filter[review/filter.ts\nFile Filtering]
    Filter --> Chunker[review/chunker.ts\nDiff Chunking]
    Chunker --> Prompt[review/prompt.ts\nPrompt Builder]
    Prompt --> Claude[ai/review.ts\nClaude API Call]
    Claude --> Parse[Zod Validation\nreview.ts schemas]
    Parse --> Comments[github/comments.ts\nPost Review]
    Comments --> GHPR[GitHub PR\nInline Comments + Summary]

    Entry --> Inputs[types/inputs.ts\nZod Input Validation]
```

---

## Components

### `src/index.ts` — Entry Point and Orchestrator
Reads and validates action inputs, calls each module in sequence, handles all errors, sets action outputs (`review_posted`, `findings_count`). Masks the API key with `core.setSecret()` before any other operation.

### `src/types/`
- **`inputs.ts`** — Zod schema + type for validated action inputs.
- **`review.ts`** — Zod schemas + types for `ReviewFinding` and `ReviewResult`. Severity and category enums defined here.
- **`github.ts`** — `DiffFile` and `PRContext` types.

### `src/github/`
- **`context.ts`** — Extracts owner, repo, PR number, base/head SHAs, draft status, and title from the GitHub Actions event payload. Validates with Zod.
- **`diff.ts`** — Fetches the unified diff from GitHub's compare-commits API via Octokit.
- **`dedup.ts`** — Checks existing PR reviews for a hidden HTML comment marker (`<!-- ai-code-reviewer: <sha> -->`) to avoid re-reviewing the same commit.
- **`comments.ts`** — Parses unified diff patches to find commentable lines, maps findings to inline positions, posts a single atomic `createReview` call. Findings that can't be placed inline appear in the review body.

### `src/review/`
- **`filter.ts`** — Excludes deleted files, binary files, files matching default or user-supplied glob patterns, and files/diffs that exceed size limits.
- **`prompt.ts`** — Builds the user-turn prompt from diff files. Defines `SYSTEM_PROMPT` with review guidelines and strict JSON output format.
- **`chunker.ts`** — Splits files into chunks of ≤150,000 characters so each Claude call stays within context limits. Files are never split across chunks.

### `src/ai/`
- **`client.ts`** — Creates and returns an `Anthropic` client with the caller-supplied API key.
- **`review.ts`** — Orchestrates one or more Claude API calls (one per chunk). Parses and validates each response; falls back to salvage mode (valid findings only) if the top-level structure is malformed.

---

## Data Flow

```
GitHub PR event
  → parse & validate inputs (Zod)
  → extract PR context (owner/repo/sha/draft)
  → check dedup marker in existing reviews
  → fetch diff (Octokit compareCommits)
  → filter files (glob patterns, size limits)
  → chunk files (≤150k chars per chunk)
  → for each chunk:
      → build prompt
      → call Claude (messages.create)
      → parse + validate JSON response (Zod, with salvage fallback)
  → merge findings + summaries
  → map findings to commentable diff lines
  → post createReview (inline comments + body summary + dedup marker)
  → set action outputs
```

---

## Folder Structure

```
ai-code-reviewer/
├── src/
│   ├── ai/
│   │   ├── client.ts       # Anthropic client factory
│   │   └── review.ts       # Claude call orchestration + response parsing
│   ├── github/
│   │   ├── comments.ts     # Post PR review (inline + summary)
│   │   ├── context.ts      # Extract PR context from event payload
│   │   ├── dedup.ts        # SHA-based review deduplication
│   │   └── diff.ts         # Fetch unified diff via Octokit
│   ├── review/
│   │   ├── chunker.ts      # Split files into context-window-safe chunks
│   │   ├── filter.ts       # Exclude irrelevant/oversized files
│   │   └── prompt.ts       # Build Claude prompts; SYSTEM_PROMPT constant
│   ├── types/
│   │   ├── github.ts       # DiffFile, PRContext types
│   │   ├── inputs.ts       # ActionInputs Zod schema + type
│   │   └── review.ts       # ReviewFinding, ReviewResult Zod schemas + types
│   └── index.ts            # Entry point
├── tests/
│   ├── fixtures/diffs.ts
│   ├── chunker.test.ts
│   ├── comments.test.ts
│   ├── filter.test.ts
│   ├── prompt.test.ts
│   └── schemas.test.ts
├── examples/
│   ├── basic.yml
│   └── advanced.yml
├── .github/workflows/
│   ├── ci.yml              # Typecheck + test + build on push/PR
│   └── release.yml         # Build + release on v* tag push
├── dist/
│   └── index.js            # Bundled entry point (committed to repo)
├── action.yml              # GitHub Action metadata
├── package.json
├── tsconfig.json
└── .gitignore
```

---

## Technology Stack

| Concern | Choice | Reason |
|---------|--------|--------|
| Language | TypeScript 7.0.2 | Type safety, modern TS features |
| Bundler | esbuild | Fast, single-file output, no runtime overhead |
| AI SDK | `@anthropic-ai/sdk` | Official Anthropic SDK |
| GitHub | `@actions/core`, `@actions/github` | Official Actions toolkit |
| Validation | Zod | Runtime validation for all external data |
| Testing | Vitest | Fast, modern, native ESM support |
| Dev runner | tsx | Zero-config TS execution for local dev |

---

## Security Considerations

- **API key masking:** `core.setSecret()` called on `anthropic_api_key` before any other operation. Any accidental log output will be redacted.
- **Input validation:** All action inputs validated with Zod before use; validation errors produce clean `setFailed` messages without leaking internals.
- **GitHub token scope:** Requires only `contents: read` and `pull-requests: write`. No `repo` or admin scopes.
- **No secrets in dist:** `dist/index.js` is a build artifact; secrets are only available at runtime via `core.getInput()`.
- **Zod on Claude output:** Claude responses are never directly used — always parsed and validated first to prevent prompt-injection side-effects from manifesting as code behaviour.

---

## API Cost and Performance

- **Diff-only review:** Only changed lines are sent, not entire files or the full repository.
- **File filtering:** Lockfiles, minified files, source maps, snapshots, and common build output directories are excluded by default.
- **Size limits:** Per-file (500 KB default) and total diff (2 MB default) limits prevent runaway costs on large PRs.
- **Deduplication:** Reviews are skipped if the same commit SHA has already been reviewed, preventing re-runs on force-pushes with no actual changes.
- **Draft skipping:** Draft PRs are skipped by default.
- **Chunking only when needed:** Most PRs fit in a single Claude call; chunking only triggers for very large diffs.
- **Configurable model:** Consumers can choose a faster/cheaper model for high-volume repos.

---

## Key Architectural Decisions

| Decision | Chosen | Rationale |
|----------|--------|-----------|
| Bundler | esbuild | Faster than ncc; produces clean single-file output; no dependency on webpack ecosystem |
| Response format | Strict JSON in system prompt | More reliable than free-text parsing; enables Zod validation; salvage mode handles partial failures |
| Deduplication | Hidden HTML comment in review body | No external state required; survives workflow re-runs; deterministic per commit SHA |
| Chunking | Character-based, file-granular | Simple and predictable; avoids splitting diffs mid-file which would confuse line numbering |
| Inline comments | `createReview` API (single call) | Atomic — all comments appear together; avoids rate-limit issues from many individual comment calls |
| Overflow findings | In review body | Findings on lines not in the diff are still surfaced rather than silently dropped |
| No RAG/vector DB | Simple context injection (Phase 8) | Avoids infrastructure complexity; sufficient for repo conventions use case |
