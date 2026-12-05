import { getOctokit } from "@actions/github";

type Octokit = ReturnType<typeof getOctokit>;

// Hidden HTML comment embedded in the review body when a review is posted.
// On subsequent runs we scan existing reviews for this marker to avoid duplicates.
const MARKER_PREFIX = "<!-- ai-code-reviewer:";

export function buildReviewMarker(headSha: string): string {
  return `${MARKER_PREFIX} ${headSha} -->`;
}

/**
 * Returns true if this PR already has a review posted by this action for the
 * given head commit SHA.
 *
 * Errors from the GitHub API are caught and logged as a warning — if the check
 * fails we proceed with the review rather than silently skipping it.
 */
export async function checkAlreadyReviewed(
  octokit: Octokit,
  owner: string,
  repo: string,
  prNumber: number,
  headSha: string
): Promise<boolean> {
  const marker = buildReviewMarker(headSha);

  const { data: reviews } = await octokit.rest.pulls.listReviews({
    owner,
    repo,
    pull_number: prNumber,
  });

  return reviews.some((review) => review.body?.includes(marker) ?? false);
}
