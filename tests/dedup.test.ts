import { describe, it, expect } from "vitest";
import { formatPastFindings, formatRejectedFindings } from "../src/github/dedup.js";

const c = (body: string, id: number | null = 1) => ({
  body,
  path: "src/a.ts",
  line: 10,
  pull_request_review_id: id,
});

describe("formatPastFindings", () => {
  it("keeps critical/high/medium and strips the suggestion", () => {
    const out = formatPastFindings(
      [
        c("🔴 **[CRITICAL / security]** SQL injection\n\n> **Suggestion:** use params"),
        c("🟠 **[HIGH / bug]** off by one"),
        c("🟡 **[MEDIUM / edge-case]** empty array"),
      ],
      new Set([1])
    );
    expect(out).toEqual([
      "- [CRITICAL] src/a.ts:10 — SQL injection",
      "- [HIGH] src/a.ts:10 — off by one",
      "- [MEDIUM] src/a.ts:10 — empty array",
    ]);
  });

  it("drops low/info, other reviewers' comments, and non-bot comments", () => {
    const out = formatPastFindings(
      [
        c("🟢 **[LOW / code-quality]** naming"),
        c("⚫ **[INFO / code-quality]** fyi"),
        c("🔴 **[CRITICAL / bug]** from another review", 2),
        c("🔴 **[CRITICAL / bug]** no review id", null),
        c("lgtm"),
      ],
      new Set([1])
    );
    expect(out).toEqual([]);
  });
});

describe("formatRejectedFindings", () => {
  const r = (up: number, down: number) => ({ "+1": up, "-1": down });

  it("keeps bot comments with more downvotes than upvotes, any severity", () => {
    const out = formatRejectedFindings([
      { ...c("🟢 **[LOW / code-quality]** naming"), reactions: r(0, 2) },
      { ...c("🟠 **[HIGH / bug]** real bug"), reactions: r(3, 1) },
      { ...c("🟠 **[HIGH / bug]** tie"), reactions: r(1, 1) },
      { ...c("human comment"), reactions: r(0, 5) },
    ]);
    expect(out).toEqual(["- [LOW] src/a.ts:10 — naming"]);
  });
});
