import type { DiffFile } from "../../src/types/github.js";

export function makeDiffFile(
  overrides: Partial<DiffFile> & { filename: string }
): DiffFile {
  return {
    status: "modified",
    additions: 1,
    deletions: 0,
    patch: "+const x = 1",
    ...overrides,
  };
}
