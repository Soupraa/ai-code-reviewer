import { describe, it, expect } from "vitest";
import { buildPrompt, numberPatch, severitiesAtLeast } from "../src/review/prompt.js";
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
    expect(buildPrompt([file])).toContain("```diff\n    1 +const x = 1\n```");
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

describe("buildPrompt past findings", () => {
  it("omits the past-findings section when there are none", () => {
    expect(buildPrompt([makeDiffFile({ filename: "a.ts" })])).not.toContain("already reported");
  });

  it("lists past findings before the diff", () => {
    const prompt = buildPrompt([makeDiffFile({ filename: "a.ts" })], { pastFindings: ["- [HIGH] a.ts:1 — bug"] });
    expect(prompt).toContain("already reported");
    expect(prompt.indexOf("- [HIGH] a.ts:1 — bug")).toBeLessThan(
      prompt.indexOf("Review the following pull request diff")
    );
  });
});

describe("numberPatch", () => {
  it("numbers context and added lines with new-file numbers, not removed lines", () => {
    const out = numberPatch("@@ -10,3 +20,3 @@\n ctx\n-old\n+new\n\\ No newline at end of file");
    expect(out.split("\n")).toEqual([
      "@@ -10,3 +20,3 @@",
      "   20  ctx",
      "      -old",
      "   21 +new",
      "      \\ No newline at end of file",
    ]);
  });
});

describe("buildPrompt severity and feedback", () => {
  it("lists allowed severities when a floor is set", () => {
    expect(severitiesAtLeast("medium")).toEqual(["critical", "high", "medium"]);
    expect(buildPrompt([], { minSeverity: "high" })).toContain("severity critical, high.");
    expect(buildPrompt([])).not.toContain("Only report findings with severity");
  });

  it("includes rejected findings", () => {
    const prompt = buildPrompt([], { rejectedFindings: ["- [LOW] x.ts:1 — nit"] });
    expect(prompt).toContain("marked these past findings as wrong");
    expect(prompt).toContain("- [LOW] x.ts:1 — nit");
  });
});
