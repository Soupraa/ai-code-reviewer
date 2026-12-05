export type DiffFileStatus =
  | "added"
  | "modified"
  | "removed"
  | "renamed"
  | "copied"
  | "changed"
  | "unchanged";

export interface DiffFile {
  filename: string;
  status: DiffFileStatus;
  additions: number;
  deletions: number;
  patch?: string;
  previousFilename?: string;
}

export interface PRContext {
  owner: string;
  repo: string;
  prNumber: number;
  baseSha: string;
  headSha: string;
  isDraft: boolean;
  title: string;
}
