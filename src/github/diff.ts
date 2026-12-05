import { getOctokit } from "@actions/github";
import type { DiffFile } from "../types/github.js";

type Octokit = ReturnType<typeof getOctokit>;

export async function getPRDiff(
  octokit: Octokit,
  owner: string,
  repo: string,
  baseSha: string,
  headSha: string
): Promise<DiffFile[]> {
  const { data } = await octokit.rest.repos.compareCommits({
    owner,
    repo,
    base: baseSha,
    head: headSha,
  });

  return (data.files ?? []).map((f) => ({
    filename: f.filename,
    status: f.status as DiffFile["status"],
    additions: f.additions,
    deletions: f.deletions,
    patch: f.patch,
    previousFilename: f.previous_filename,
  }));
}
