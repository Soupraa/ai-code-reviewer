# AI Code Reviewer

A GitHub Action that automatically reviews pull requests using the [Claude API](https://www.anthropic.com/). Posts inline comments and an overall summary directly on the PR — no backend, no infrastructure required.

## How it works

1. Triggers on `pull_request` events (opened, reopened, synchronize)
2. Fetches the PR diff via the GitHub API
3. Filters out lockfiles, generated files, binaries, and oversized diffs
4. Sends the relevant changes to Claude
5. Validates the structured response
6. Posts inline comments on changed lines and an overall review summary

## Setup

### 1. Add your Anthropic API key

In your repository go to **Settings → Secrets and variables → Actions** and add:

- `ANTHROPIC_API_KEY` — your key from [console.anthropic.com](https://console.anthropic.com/)

### 2. Create the workflow file

`.github/workflows/ai-review.yml`:

```yaml
name: AI Code Review

on:
  pull_request:
    types: [opened, reopened, synchronize]

jobs:
  review:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pull-requests: write
    steps:
      - uses: Soupraa/ai-code-reviewer@v1
        with:
          anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}
          github_token: ${{ secrets.GITHUB_TOKEN }}
```

That's it. Open a pull request and the review will appear automatically.

## Configuration

All inputs are optional except `anthropic_api_key` and `github_token`.

| Input | Default | Description |
|-------|---------|-------------|
| `anthropic_api_key` | — | **Required.** Your Anthropic API key |
| `github_token` | — | **Required.** GitHub token for reading diffs and posting comments |
| `model` | `claude-sonnet-4-5` | Claude model to use |
| `max_tokens` | `4096` | Maximum output tokens per Claude response |
| `skip_drafts` | `true` | Skip draft pull requests |
| `max_file_size_kb` | `500` | Per-file diff size limit in KB — larger files are skipped |
| `max_diff_size_kb` | `2000` | Total diff size limit in KB — files beyond this are skipped |
| `exclude_patterns` | — | Newline-separated glob patterns for files to exclude |

### Outputs

| Output | Description |
|--------|-------------|
| `review_posted` | `true` if a review was posted, `false` if skipped |
| `findings_count` | Number of findings returned by the review |

### Advanced example

```yaml
- uses: Soupraa/ai-code-reviewer@v1
  with:
    anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}
    github_token: ${{ secrets.GITHUB_TOKEN }}
    model: claude-opus-4-6
    max_tokens: 8192
    skip_drafts: false
    max_file_size_kb: 250
    max_diff_size_kb: 1000
    exclude_patterns: |
      src/generated/**
      **/*.pb.go
      migrations/**
```

## Default exclusions

The following are always excluded regardless of configuration:

- Lock files (`package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, etc.)
- Minified files (`*.min.js`, `*.min.css`)
- Source maps (`*.map`)
- Snapshots (`*.snap`)
- Build output directories (`dist/**`, `build/**`, `out/**`, `.next/**`, `.nuxt/**`, `coverage/**`)
- Binary files and files with no diff

## What Claude reviews

- Bugs and logic errors
- Security vulnerabilities
- Performance problems
- Unhandled edge cases
- Missing or incorrect error handling
- Code quality and maintainability
- Potential regressions

## Cost

You pay for your own API usage directly with Anthropic — there is no intermediary. Costs are kept low by reviewing only diffs (not full files), skipping irrelevant files, and deduplicating reviews so the same commit is never reviewed twice.

A typical small-to-medium PR costs a few cents with `claude-sonnet-4-5`.

## License

MIT
