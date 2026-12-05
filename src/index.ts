import "dotenv/config";
import * as core from "@actions/core";
import * as github from "@actions/github";
import { z } from "zod";
import { ActionInputsSchema, type ActionInputs } from "./types/inputs.js";
import { getPRContext } from "./github/context.js";
import { getPRDiff } from "./github/diff.js";
import { checkAlreadyReviewed } from "./github/dedup.js";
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
    model: core.getInput("model") || "claude-sonnet-4-5",
    maxTokens: Number(core.getInput("max_tokens") || "4096"),
    excludePatterns: core.getMultilineInput("exclude_patterns").filter(Boolean),
    skipDrafts: core.getInput("skip_drafts") !== "false",
    maxFileSizeKb: Number(core.getInput("max_file_size_kb") || "500"),
    maxDiffSizeKb: Number(core.getInput("max_diff_size_kb") || "2000"),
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

  // Skip if this exact commit has already been reviewed
  try {
    const alreadyReviewed = await checkAlreadyReviewed(
      octokit,
      prContext.owner,
      prContext.repo,
      prContext.prNumber,
      prContext.headSha
    );
    if (alreadyReviewed) {
      core.info(
        `Commit ${prContext.headSha.slice(0, 7)} has already been reviewed. Skipping.`
      );
      core.setOutput("review_posted", "false");
      core.setOutput("findings_count", "0");
      return;
    }
  } catch (err) {
    core.warning(
      `Could not check for existing reviews: ${err instanceof Error ? err.message : String(err)}. Proceeding.`
    );
  }

  // Fetch and filter the diff
  const files = await getPRDiff(
    octokit,
    prContext.owner,
    prContext.repo,
    prContext.baseSha,
    prContext.headSha
  );
  core.info(`Fetched ${files.length} changed file(s).`);

  const { files: filtered, excluded } = filterFiles(files, {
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

  core.info(`${filtered.length} file(s) queued for review:`);
  for (const f of filtered) {
    core.info(`  ${f.filename} (+${f.additions}/-${f.deletions})`);
  }

  // Run Claude review
  core.info(`Running AI review with model: ${inputs.model}`);
  const reviewResult = await runReview(filtered, inputs);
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
    filtered
  );
  core.info("Review published.");
  core.setOutput("review_posted", "true");
  core.setOutput("findings_count", String(reviewResult.findings.length));
}

main().catch((err) => {
  core.setFailed(err instanceof Error ? err.message : String(err));
});
