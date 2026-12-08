# AI Code Reviewer

A GitHub Action that automatically reviews pull requests using the [Claude API](https://www.anthropic.com/). Posts inline comments and an overall summary directly on the PR — no backend, no infrastructure required.

## How it works

1. Triggers on `pull_request` events (opened, reopened, synchronize)
2. Fetches the PR diff via the GitHub API. On later pushes, only the changes since the last reviewed commit are reviewed
3. Filters out lockfiles, generated files, binaries, and oversized diffs, and skips docs-only changes
4. Sends the relevant changes to Claude, along with earlier critical/high/medium findings on the PR (so they aren't repeated) and findings your team downvoted
5. Validates the structured response and drops findings below `min_severity` or `min_confidence`
6. Posts inline comments on changed lines and an overall review summary

## Teaching the reviewer

React 👎 to a review comment that is wrong or not useful. On later runs, comments with more 👎 than 👍 (from the 100 most recently updated review comments in the repo) are sent to Claude as examples not to repeat.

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
      - uses: Soupraa/ai-code-reviewer@v2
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
| `model` | `claude-sonnet-5-5` | Claude model to use |
| `max_tokens` | `16000` | Maximum output tokens (including thinking) per Claude response |
| `min_severity` | `medium` | Lowest severity to report (`critical`, `high`, `medium`, `low`, `info`) |
| `min_confidence` | `0.65` | Drop findings the model is less confident about (0–1) |
| `effort` | `medium` | How hard the model thinks (`low`, `medium`, `high`, `xhigh`, `max`). Higher catches more but costs more. Use `none` for older models without effort support |
| `request_changes` | `false` | Use "Request changes" when critical/high findings exist |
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
- uses: Soupraa/ai-code-reviewer@v2
  with:
    anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}
    github_token: ${{ secrets.GITHUB_TOKEN }}
    model: claude-opus-5-5
    max_tokens: 32000
    min_severity: low
    min_confidence: 0.5
    request_changes: true
    skip_drafts: false
    max_file_size_kb: 250
    max_diff_size_kb: 1000
    exclude_patterns: |
      src/generated/**
      **/*.pb.go
      migrations/**
```

### Tuning tips

- **Too noisy?** Raise `min_confidence` (e.g. `0.8`) or `min_severity` (e.g. `high`), and 👎 the comments you don't want (see [Teaching the reviewer](#teaching-the-reviewer)).
- **Missing real issues?** Lower `min_confidence` (e.g. `0.5`), set `min_severity: low`, raise `effort` to `high`, or use a stronger `model`.
- **Too expensive?** Set `effort: low`, or use `model: claude-haiku-5-5`.
- **Want it to block merges?** Set `request_changes: true`. Critical/high findings then submit as "Request changes" instead of a comment.
- **Reviews cut off?** Raise `max_tokens`. Newer models think before answering, and that thinking counts toward the limit.

## Default exclusions

The following are always excluded regardless of configuration:

- Lock files (`package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, etc.)
- Minified files (`*.min.js`, `*.min.css`)
- Source maps (`*.map`)
- Snapshots (`*.snap`)
- Build output directories (`dist/**`, `build/**`, `out/**`, `.next/**`, `.nuxt/**`, `coverage/**`)
- GitHub config (`.github/**`)
- Binary files and files with no diff

PRs that only change documentation (`.md`, `.mdx`, `.txt`, `.rst`) are skipped entirely.

## What Claude reviews

- Bugs and logic errors
- Security vulnerabilities
- Performance problems
- Unhandled edge cases
- Missing or incorrect error handling
- Code quality and maintainability
- Potential regressions

## Cost

You pay for your own API usage directly with Anthropic — there is no intermediary. Costs are kept low by:

- Reviewing only diffs, not full files
- Reviewing only what changed since the last review when you push new commits
- Never reviewing the same commit twice
- Skipping excluded files and docs-only PRs
- Asking the model to skip findings below `min_severity`
- Thinking at `medium` effort by default (thinking is billed as output tokens)

The default model is `claude-sonnet-5-5`. Set `model` in your workflow to use a different one, e.g. `claude-haiku-5-5` for lower cost or `claude-opus-5-5` for deeper reviews.

## License

MIT
