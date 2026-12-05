import { describe, it, expect } from "vitest";
import { getCommentableLines } from "../src/github/comments.js";

describe("getCommentableLines", () => {
  it("added line is commentable", () => {
    const lines = getCommentableLines("@@ -1,0 +1,1 @@\n+const x = 1");
    expect(lines.has(1)).toBe(true);
  });

  it("deleted line is not in the new file", () => {
    const lines = getCommentableLines("@@ -1,1 +1,0 @@\n-const x = 1");
    expect(lines.has(1)).toBe(false);
  });

  it("context line is commentable", () => {
    const lines = getCommentableLines("@@ -1,1 +1,1 @@\n const x = 1");
    expect(lines.has(1)).toBe(true);
  });

  it("tracks line numbers correctly across a hunk with mixed lines", () => {
    const patch = "@@ -1,3 +1,3 @@\n context\n+added\n-removed";
    const lines = getCommentableLines(patch);
    expect(lines.has(1)).toBe(true); // context at new line 1
    expect(lines.has(2)).toBe(true); // added at new line 2
    expect(lines.has(3)).toBe(false); // removed not in new file
  });

  it("resets line counter at each hunk header", () => {
    const patch =
      "@@ -1,1 +1,1 @@\n+line1\n@@ -10,1 +10,1 @@\n+line10";
    const lines = getCommentableLines(patch);
    expect(lines.has(1)).toBe(true);
    expect(lines.has(10)).toBe(true);
    expect(lines.has(2)).toBe(false);
  });

  it("returns empty set for a patch with only deletions", () => {
    const lines = getCommentableLines("@@ -1,2 +0,0 @@\n-line1\n-line2");
    expect(lines.size).toBe(0);
  });
});
