import { describe, it, expect } from "vitest";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { filterFindings } from "../src/ai/review.js";
import { ReviewResultSchema, type ReviewFinding } from "../src/types/review.js";

const finding = (o: Partial<ReviewFinding>): ReviewFinding => ({
  file: "a.ts",
  line: 1,
  severity: "high",
  category: "bug",
  message: "m",
  confidence: 0.9,
  ...o,
});

describe("filterFindings", () => {
  it("drops findings below severity floor or confidence threshold", () => {
    const result = filterFindings(
      {
        summary: "s",
        findings: [
          finding({ message: "keep" }),
          finding({ message: "low sev", severity: "low" }),
          finding({ message: "unsure", confidence: 0.5 }),
          finding({ message: "edge", severity: "medium", confidence: 0.7 }),
        ],
      },
      { minSeverity: "medium", minConfidence: 0.7 }
    );
    expect(result.findings.map((f) => f.message)).toEqual(["keep", "edge"]);
  });
});

describe("structured output schema", () => {
  it("converts to a JSON schema the SDK accepts", () => {
    expect(() => betaZodOutputFormat(ReviewResultSchema)).not.toThrow();
  });
});
