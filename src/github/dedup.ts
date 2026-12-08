import { getOctokit } from "@actions/github";

type Octokit = ReturnType<typeof getOctokit>;

// Hidden HTML comment embedded in the review body when a review is posted.
// On subsequent runs we scan existing reviews for this marker to avoid duplicates
// and to find the last reviewed commit.
const MARKER_PREFIX = "<!-- ai-code-reviewer:";
const MARKER_RE = /<!-- ai-code-reviewer: (\S+) -->/;

// Matches the badge written by formatFindingComment in comments.ts.
const FINDING_RE = /\*\*\[(CRITICAL|HIGH|MEDIUM|LOW|INFO) \/ [^\]]+\]\*\* /;
const PAST_SEVERITIES = new Set(["CRITICAL", "HIGH", "MEDIUM"]);
const MAX_REJECTED = 20;

export function buildReviewMarker(headSha: string): string {
  return `${MARKER_PREFIX} ${headSha} -->`;
}

export interface PriorReviews {
  /** SHAs reviewed by this action, oldest first. */
  reviewedShas: string[];
  reviewIds: Set<number>;
}

/** Find reviews previously posted by this action on the PR. */
export async function getPriorReviews(
  octokit: Octokit,
  owner: string,
  repo: string,
  prNumber: number
): Promise<PriorReviews> {
  const reviews = await octokit.paginate(octokit.rest.pulls.listReviews, {
    owner,
    repo,
    pull_number: prNumber,
    per_page: 100,
  });

  const reviewedShas: string[] = [];
  const reviewIds = new Set<number>();
  for (const review of reviews) {
    const sha = review.body?.match(MARKER_RE)?.[1];
    if (sha) {
      reviewedShas.push(sha);
      reviewIds.add(review.id);
    }
  }
  return { reviewedShas, reviewIds };
}

interface BotComment {
  body: string;
  path: string;
  line?: number | null;
  original_line?: number | null;
  pull_request_review_id: number | null;
  reactions?: { "+1": number; "-1": number };
}

/** One-line summary of a comment this action wrote, or null if it isn't one. */
function summarize(c: BotComment): { severity: string; text: string } | null {
  const m = c.body.match(FINDING_RE);
  if (!m || m.index === undefined) return null;
  const message = c.body
    .slice(m.index + m[0].length)
    .split("\n> **Suggestion:**")[0]!
    .trim();
  return {
    severity: m[1]!,
    text: `- [${m[1]}] ${c.path}:${c.line ?? c.original_line ?? "?"} — ${message}`,
  };
}

/**
 * Turn this action's earlier inline comments on this PR into one-line
 * summaries, keeping only critical/high/medium findings.
 */
export function formatPastFindings(comments: BotComment[], reviewIds: Set<number>): string[] {
  return comments.flatMap((c) => {
    if (c.pull_request_review_id === null || !reviewIds.has(c.pull_request_review_id)) return [];
    const s = summarize(c);
    return s && PAST_SEVERITIES.has(s.severity) ? [s.text] : [];
  });
}

/** This action's comments that got more 👎 than 👍. */
export function formatRejectedFindings(comments: BotComment[]): string[] {
  return comments
    .flatMap((c) => {
      const s = summarize(c);
      const r = c.reactions;
      return s && r && r["-1"] > r["+1"] ? [s.text] : [];
    })
    .slice(0, MAX_REJECTED);
}

export async function getPastFindings(
  octokit: Octokit,
  owner: string,
  repo: string,
  prNumber: number,
  reviewIds: Set<number>
): Promise<string[]> {
  if (reviewIds.size === 0) return [];
  const comments = await octokit.paginate(octokit.rest.pulls.listReviewComments, {
    owner,
    repo,
    pull_number: prNumber,
    per_page: 100,
  });
  return formatPastFindings(comments, reviewIds);
}

/**
 * Downvoted findings from recent review comments across the whole repo,
 * so the reviewer stops repeating what the team has rejected.
 */
export async function getRejectedFindings(
  octokit: Octokit,
  owner: string,
  repo: string
): Promise<string[]> {
  // shortcut: only the 100 most recently updated comments are scanned; paginate or store feedback if the repo is busy enough that this misses useful votes.
  const { data } = await octokit.rest.pulls.listReviewCommentsForRepo({
    owner,
    repo,
    sort: "updated",
    direction: "desc",
    per_page: 100,
  });
  return formatRejectedFindings(data);
}
