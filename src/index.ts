import "dotenv/config";
import * as core from "@actions/core";
import * as github from "@actions/github";
import { z } from "zod";
import { ActionInputsSchema, type ActionInputs } from "./types/inputs.js";
import { getPRContext } from "./github/context.js";
import { getPRDiff } from "./github/diff.js";
import {
  getPastFindings,
  getPriorReviews,
  getRejectedFindings,
  type PriorReviews,
} from "./github/dedup.js";
import { filterFiles } from "./review/filter.js";
import { runReview } from "./ai/review.js";
import { publishReview } from "./github/comments.js";

function camelToSnake(s: string): string {
  return s.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase());
}

function parseInputs(): ActionInputs {
  return ActionInputsSchema.parse({
    anthropicApiKey: core.getInput("anthropic_api_key", { required: true }),
    githubToken: core.getInput("github_token", { required: true }),
    model: core.getInput("model") || "claude-sonnet-5-5",
    maxTokens: Number(core.getInput("max_tokens") || "16000"),
    excludePatterns: core.getMultilineInput("exclude_patterns").filter(Boolean),
    skipDrafts: core.getInput("skip_drafts") !== "false",
    maxFileSizeKb: Number(core.getInput("max_file_size_kb") || "500"),
    maxDiffSizeKb: Number(core.getInput("max_diff_size_kb") || "2000"),
    minSeverity: core.getInput("min_severity") || "medium",
    minConfidence: Number(core.getInput("min_confidence") || "0.65"),
    requestChanges: core.getInput("request_changes") === "true",
    effort: core.getInput("effort") || "medium",
  });
}

async function main() {
  // Mask the API key as early as possible — before any error can expose it
  core.setSecret(core.getInput("anthropic_api_key"));

  let inputs: ActionInputs;
  try {
    inputs = parseInputs();
  } catch (err) {
    if (err instanceof z.ZodError) {
      core.setFailed(
        `Invalid configuration: ${err.issues.map((i) => `${i.path.map((p) => typeof p === "string" ? camelToSnake(p) : p).join(".")}: ${i.message}`).join("; ")}`
      );
      return;
    }
    throw err;
  }

  const prContext = getPRContext();
  core.info(`Reviewing PR #${prContext.prNumber}: ${prContext.title}`);
  core.info(
    `Base: ${prContext.baseSha.slice(0, 7)} → Head: ${prContext.headSha.slice(0, 7)}`
  );

  if (prContext.isDraft && inputs.skipDrafts) {
    core.info("Skipping draft PR (set skip_drafts: false to review drafts).");
    core.setOutput("review_posted", "false");
    core.setOutput("findings_count", "0");
    return;
  }

  const octokit = github.getOctokit(inputs.githubToken);

  // Look up earlier reviews by this action: skip if this commit was reviewed,
  // otherwise review only what changed since the last reviewed commit.
  let prior: PriorReviews = { reviewedShas: [], reviewIds: new Set() };
  let pastFindings: string[] = [];
  try {
    prior = await getPriorReviews(
      octokit,
      prContext.owner,
      prContext.repo,
      prContext.prNumber
    );
    pastFindings = await getPastFindings(
      octokit,
      prContext.owner,
      prContext.repo,
      prContext.prNumber,
      prior.reviewIds
    );
  } catch (err) {
    core.warning(
      `Could not check for existing reviews: ${err instanceof Error ? err.message : String(err)}. Proceeding.`
    );
  }

  let rejectedFindings: string[] = [];
  try {
    rejectedFindings = await getRejectedFindings(octokit, prContext.owner, prContext.repo);
    if (rejectedFindings.length > 0) {
      core.info(`Passing ${rejectedFindings.length} downvoted past finding(s) to the reviewer.`);
    }
  } catch (err) {
    core.warning(
      `Could not read reviewer feedback: ${err instanceof Error ? err.message : String(err)}. Proceeding.`
    );
  }

  if (prior.reviewedShas.includes(prContext.headSha)) {
    core.info(
      `Commit ${prContext.headSha.slice(0, 7)} has already been reviewed. Skipping.`
    );
    core.setOutput("review_posted", "false");
    core.setOutput("findings_count", "0");
    return;
  }

  // Full PR diff: used for inline comment placement (GitHub rejects lines outside it)
  const files = await getPRDiff(
    octokit,
    prContext.owner,
    prContext.repo,
    prContext.baseSha,
    prContext.headSha
  );
  core.info(`Fetched ${files.length} changed file(s).`);

  let toReview = files;
  const lastSha = prior.reviewedShas.at(-1);
  if (lastSha) {
    try {
      const prFiles = new Set(files.map((f) => f.filename));
      // Intersect with the PR diff so files only touched by merging the base branch are skipped.
      // shortcut: base-branch changes merged into a file the PR also touches still get reviewed; fix by diffing against the merge commit's parents if it gets noisy.
      toReview = (
        await getPRDiff(octokit, prContext.owner, prContext.repo, lastSha, prContext.headSha)
      ).filter((f) => prFiles.has(f.filename));
      core.info(
        `Incremental review: ${toReview.length} file(s) changed since ${lastSha.slice(0, 7)}.`
      );
    } catch (err) {
      // e.g. last reviewed commit no longer exists after a force-push
      core.warning(
        `Could not diff against last reviewed commit ${lastSha.slice(0, 7)}: ${err instanceof Error ? err.message : String(err)}. Reviewing full PR.`
      );
    }
  }
  if (pastFindings.length > 0) {
    core.info(`Passing ${pastFindings.length} past critical/high/medium finding(s) to the reviewer.`);
  }

  const { files: filtered, excluded } = filterFiles(toReview, {
    excludePatterns: inputs.excludePatterns,
    maxFileSizeKb: inputs.maxFileSizeKb,
    maxDiffSizeKb: inputs.maxDiffSizeKb,
  });

  if (excluded.length > 0) {
    core.info(`Excluded ${excluded.length} file(s) from review.`);
    for (const f of excluded) {
      core.debug(`  skipped: ${f.filename} — ${f.reason}`);
    }
  }

  if (filtered.length === 0) {
    core.info("No reviewable files after filtering. Skipping review.");
    core.setOutput("review_posted", "false");
    core.setOutput("findings_count", "0");
    return;
  }

  // shortcut: extension list only; add more doc types here if docs-only PRs still get reviewed.
  if (filtered.every((f) => /\.(md|mdx|txt|rst)$/i.test(f.filename))) {
    core.info("Only documentation changed. Skipping review.");
    core.setOutput("review_posted", "false");
    core.setOutput("findings_count", "0");
    return;
  }

  core.info(`${filtered.length} file(s) queued for review:`);
  for (const f of filtered) {
    core.info(`  ${f.filename} (+${f.additions}/-${f.deletions})`);
  }

  // Run Claude review
  const reviewResult = await runReview(filtered, inputs, { pastFindings, rejectedFindings });
  core.info(
    `Review complete: ${reviewResult.findings.length} finding(s).`
  );

  if (reviewResult.findings.length > 0) {
    for (const f of reviewResult.findings) {
      core.info(`  [${f.severity}] ${f.file}:${f.line} — ${f.message}`);
    }
  }

  core.info(`Summary: ${reviewResult.summary}`);

  core.info("Publishing review to GitHub…");
  await publishReview(
    octokit,
    prContext.owner,
    prContext.repo,
    prContext.prNumber,
    prContext.headSha,
    reviewResult,
    files,
    inputs.requestChanges
  );
  core.info("Review published.");
  core.setOutput("review_posted", "true");
  core.setOutput("findings_count", String(reviewResult.findings.length));
}

main().catch((err) => {
  core.setFailed(err instanceof Error ? err.message : String(err));
});
