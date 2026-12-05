import { describe, it, expect } from "vitest";
import { buildPrompt } from "../src/review/prompt.js";
import { makeDiffFile } from "./fixtures/diffs.js";

describe("buildPrompt", () => {
  it("contains the instruction preamble", () => {
    const prompt = buildPrompt([makeDiffFile({ filename: "a.ts" })]);
    expect(prompt).toContain("Review the following pull request diff");
  });

  it("includes the file header with status and line counts", () => {
    const file = makeDiffFile({
      filename: "src/foo.ts",
      status: "modified",
      additions: 3,
      deletions: 1,
    });
    expect(buildPrompt([file])).toContain("### src/foo.ts (modified, +3/-1)");
  });

  it("wraps the patch in a diff code block", () => {
    const file = makeDiffFile({ filename: "a.ts", patch: "+const x = 1" });
    expect(buildPrompt([file])).toContain("```diff\n+const x = 1\n```");
  });

  it("omits files with no patch", () => {
    const files = [
      makeDiffFile({ filename: "a.ts", patch: "+x" }),
      makeDiffFile({ filename: "b.ts", patch: undefined }),
    ];
    const prompt = buildPrompt(files);
    expect(prompt).toContain("a.ts");
    expect(prompt).not.toContain("b.ts");
  });

  it("returns a non-empty string for zero files", () => {
    const prompt = buildPrompt([]);
    expect(typeof prompt).toBe("string");
    expect(prompt).toContain("Review the following pull request diff");
  });
});
