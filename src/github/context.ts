import * as github from "@actions/github";
import { z } from "zod";
import type { PRContext } from "../types/github.js";

const PullRequestPayloadSchema = z.object({
  number: z.number(),
  draft: z.boolean().optional().default(false),
  title: z.string(),
  base: z.object({ sha: z.string() }),
  head: z.object({ sha: z.string() }),
});

export function getPRContext(): PRContext {
  const { eventName, payload, repo } = github.context;

  if (eventName !== "pull_request" && eventName !== "pull_request_target") {
    throw new Error(
      `This action only supports pull_request events. Received: ${eventName}`
    );
  }

  const parsed = PullRequestPayloadSchema.safeParse(payload.pull_request);
  if (!parsed.success) {
    throw new Error(
      `Unexpected pull_request payload shape: ${parsed.error.message}`
    );
  }

  const pr = parsed.data;

  return {
    owner: repo.owner,
    repo: repo.repo,
    prNumber: pr.number,
    baseSha: pr.base.sha,
    headSha: pr.head.sha,
    isDraft: pr.draft,
    title: pr.title,
  };
}
