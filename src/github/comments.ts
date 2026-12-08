import * as core from "@actions/core";
import { getOctokit } from "@actions/github";
import type { DiffFile } from "../types/github.js";
import type { ReviewFinding, ReviewResult } from "../types/review.js";
import { buildReviewMarker } from "./dedup.js";

type Octokit = ReturnType<typeof getOctokit>;

/**
 * Parse a unified diff patch and return the set of line numbers in the
 * new file that can receive inline review comments.
 *
 * Both context lines and added lines are commentable; deleted lines are not
 * present in the new file and are skipped.
 */
export function getCommentableLines(patch: string): Set<number> {
  const lines = new Set<number>();
  let newLine = 0;

  for (const line of patch.split("\n")) {
    if (line.startsWith("@@")) {
      // @@ -old_start[,old_count] +new_start[,new_count] @@
      const match = line.match(/@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
      if (match) {
        newLine = parseInt(match[1], 10) - 1;
      }
    } else if (line.startsWith("-") || line.startsWith("\\")) {
      // Deleted line or "\ No newline at end of file" marker — not in new file
    } else if (line.startsWith("+")) {
      newLine++;
      lines.add(newLine);
    } else {
      // Context line
      newLine++;
      lines.add(newLine);
    }
  }

  return lines;
}

const SEVERITY_CIRCLE: Record<string, string> = {
  critical: "🔴",
  high: "🟠",
  medium: "🟡",
  low: "🟢",
  info: "⚫",
};

function severityCircle(severity: string): string {
  return SEVERITY_CIRCLE[severity] ?? "⚫";
}

function formatFindingComment(finding: ReviewFinding): string {
  const circle = severityCircle(finding.severity);
  const badge = `${circle} **[${finding.severity.toUpperCase()} / ${finding.category}]**`;
  const lines = [`${badge} ${finding.message}`];
  if (finding.suggestion) {
    lines.push(`\n> **Suggestion:** ${finding.suggestion}`);
  }
  return lines.join("\n");
}

function buildReviewBody(
  summary: string,
  overflow: ReviewFinding[],
  headSha: string
): string {
  const parts: string[] = [];
  parts.push(`## AI Code Review\n\n${summary}`);

  if (overflow.length > 0) {
    parts.push("\n\n---\n\n### Additional Findings");
    parts.push(
      "\n_The following findings could not be placed as inline comments:_\n"
    );
    for (const f of overflow) {
      const badge = `${severityCircle(f.severity)} **[${f.severity.toUpperCase()}]**`;
      const location = `\`${f.file}:${f.line}\``;
      parts.push(`\n- ${badge} ${location} — ${f.message}`);
      if (f.suggestion) {
        parts.push(`\n  > ${f.suggestion}`);
      }
    }
  }

  parts.push(`\n\n${buildReviewMarker(headSha)}`);
  return parts.join("");
}

/**
 * Post a GitHub PR review: inline comments for findings that map to diff
 * positions, and an overall summary (plus any overflow findings that could
 * not be placed inline).
 *
 * Uses a single `createReview` call so all comments appear atomically.
 * The review body always includes the hidden SHA dedup marker.
 */
export async function publishReview(
  octokit: Octokit,
  owner: string,
  repo: string,
  prNumber: number,
  headSha: string,
  reviewResult: ReviewResult,
  diffFiles: DiffFile[],
  requestChanges = false
): Promise<void> {
  // Build filename → commentable line numbers map
  const commentableMap = new Map<string, Set<number>>();
  for (const file of diffFiles) {
    if (file.patch) {
      commentableMap.set(file.filename, getCommentableLines(file.patch));
    }
  }

  type InlineComment = {
    path: string;
    line: number;
    side: "RIGHT";
    body: string;
  };

  const inlineComments: InlineComment[] = [];
  const overflowFindings: ReviewFinding[] = [];

  for (const finding of reviewResult.findings) {
    const commentableLines = commentableMap.get(finding.file);
    if (commentableLines?.has(finding.line)) {
      inlineComments.push({
        path: finding.file,
        line: finding.line,
        side: "RIGHT",
        body: formatFindingComment(finding),
      });
    } else {
      overflowFindings.push(finding);
    }
  }

  const event =
    requestChanges &&
    reviewResult.findings.some(
      (f) => f.severity === "critical" || f.severity === "high"
    )
      ? "REQUEST_CHANGES"
      : "COMMENT";

  core.info(
    `Posting review: ${inlineComments.length} inline comment(s), ${overflowFindings.length} finding(s) in summary body.`
  );
  core.debug(
    `Review event: ${event === "REQUEST_CHANGES" ? "REQUEST_CHANGES (critical/high findings present)" : "COMMENT"}`
  );

  const body = buildReviewBody(reviewResult.summary, overflowFindings, headSha);

  await octokit.rest.pulls.createReview({
    owner,
    repo,
    pull_number: prNumber,
    commit_id: headSha,
    body,
    event,
    comments: inlineComments,
  });
}
