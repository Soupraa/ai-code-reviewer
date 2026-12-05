import { describe, it, expect } from "vitest";
import { filterFiles } from "../src/review/filter.js";
import { makeDiffFile } from "./fixtures/diffs.js";

const OPTS = { excludePatterns: [], maxFileSizeKb: 500, maxDiffSizeKb: 2000 };

describe("filterFiles", () => {
  it("excludes removed files", () => {
    const { files, excluded } = filterFiles(
      [makeDiffFile({ filename: "foo.ts", status: "removed" })],
      OPTS
    );
    expect(files).toHaveLength(0);
    expect(excluded[0]?.reason).toBe("file deleted");
  });

  it("excludes files with no patch", () => {
    const { excluded } = filterFiles(
      [makeDiffFile({ filename: "foo.ts", patch: undefined })],
      OPTS
    );
    expect(excluded[0]?.reason).toMatch(/no diff available/);
  });

  it("excludes package-lock.json by default", () => {
    const { files } = filterFiles(
      [makeDiffFile({ filename: "package-lock.json" })],
      OPTS
    );
    expect(files).toHaveLength(0);
  });

  it("excludes files in dist/ by default", () => {
    const { files } = filterFiles(
      [makeDiffFile({ filename: "dist/index.js" })],
      OPTS
    );
    expect(files).toHaveLength(0);
  });

  it("excludes *.min.js by default", () => {
    const { files } = filterFiles(
      [makeDiffFile({ filename: "app.min.js" })],
      OPTS
    );
    expect(files).toHaveLength(0);
  });

  it("excludes files matching a custom pattern", () => {
    const { files } = filterFiles(
      [makeDiffFile({ filename: "src/gen/types.ts" })],
      { ...OPTS, excludePatterns: ["src/gen/**"] }
    );
    expect(files).toHaveLength(0);
  });

  it("excludes a file in a subdir matching a basename-only pattern", () => {
    const { files } = filterFiles(
      [makeDiffFile({ filename: "vendor/Gemfile.lock" })],
      OPTS
    );
    expect(files).toHaveLength(0);
  });

  it("excludes a file whose patch exceeds maxFileSizeKb", () => {
    const { excluded } = filterFiles(
      [makeDiffFile({ filename: "big.ts", patch: "x".repeat(501 * 1024) })],
      { ...OPTS, maxFileSizeKb: 500 }
    );
    expect(excluded[0]?.reason).toMatch(/exceeds limit/);
  });

  it("excludes the second file once total diff exceeds maxDiffSizeKb", () => {
    const largePatch = "x".repeat(1001 * 1024);
    const { files, excluded } = filterFiles(
      [
        makeDiffFile({ filename: "a.ts", patch: largePatch }),
        makeDiffFile({ filename: "b.ts", patch: largePatch }),
      ],
      { ...OPTS, maxFileSizeKb: 2000, maxDiffSizeKb: 2000 }
    );
    expect(files).toHaveLength(1);
    expect(excluded[0]?.reason).toMatch(/total diff size limit/);
  });

  it("includes a file when total is exactly at the maxDiffSizeKb boundary", () => {
    const patch = "x".repeat(1000 * 1024);
    const { files, excluded } = filterFiles(
      [
        makeDiffFile({ filename: "a.ts", patch }),
        makeDiffFile({ filename: "b.ts", patch }),
      ],
      { ...OPTS, maxFileSizeKb: 2000, maxDiffSizeKb: 2000 }
    );
    expect(files).toHaveLength(2);
    expect(excluded).toHaveLength(0);
  });

  it("passes a valid file through unchanged", () => {
    const file = makeDiffFile({ filename: "src/app.ts" });
    const { files, excluded } = filterFiles([file], OPTS);
    expect(files).toHaveLength(1);
    expect(excluded).toHaveLength(0);
  });
});
