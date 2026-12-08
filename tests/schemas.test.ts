import { describe, it, expect } from "vitest";
import {
  ReviewFindingSchema,
  ReviewResultSchema,
} from "../src/types/review.js";

const V = {
  file: "src/app.ts",
  line: 42,
  severity: "high",
  category: "bug",
  message: "oops",
  confidence: 0.9,
};

describe("ReviewFindingSchema", () => {
  it("accepts a valid finding", () => {
    expect(ReviewFindingSchema.safeParse(V).success).toBe(true);
  });

  it("accepts a finding without suggestion", () => {
    const { suggestion: _, ...noSuggestion } = { ...V, suggestion: undefined };
    expect(ReviewFindingSchema.safeParse(noSuggestion).success).toBe(true);
  });

  it("accepts a finding with suggestion", () => {
    expect(
      ReviewFindingSchema.safeParse({ ...V, suggestion: "fix it" }).success
    ).toBe(true);
  });

  it("accepts critical severity and regression category", () => {
    expect(
      ReviewFindingSchema.safeParse({
        ...V,
        severity: "critical",
        category: "regression",
      }).success
    ).toBe(true);
  });

  it("rejects line 0", () => {
    expect(ReviewFindingSchema.safeParse({ ...V, line: 0 }).success).toBe(
      false
    );
  });

  it("rejects negative line", () => {
    expect(ReviewFindingSchema.safeParse({ ...V, line: -1 }).success).toBe(
      false
    );
  });

  it("rejects unknown severity", () => {
    expect(
      ReviewFindingSchema.safeParse({ ...V, severity: "unknown" }).success
    ).toBe(false);
  });

  it("rejects unknown category", () => {
    expect(
      ReviewFindingSchema.safeParse({ ...V, category: "typo" }).success
    ).toBe(false);
  });

  it("rejects a missing required field", () => {
    expect(
      ReviewFindingSchema.safeParse({
        line: 1,
        severity: "high",
        category: "bug",
        message: "x",
      }).success
    ).toBe(false);
  });
});

describe("ReviewResultSchema", () => {
  it("accepts empty findings with a summary", () => {
    expect(
      ReviewResultSchema.safeParse({ findings: [], summary: "ok" }).success
    ).toBe(true);
  });

  it("accepts a valid finding in the array", () => {
    expect(
      ReviewResultSchema.safeParse({ findings: [V], summary: "one" }).success
    ).toBe(true);
  });

  it("rejects an invalid finding in the array", () => {
    expect(
      ReviewResultSchema.safeParse({
        findings: [{ ...V, line: 0 }],
        summary: "x",
      }).success
    ).toBe(false);
  });

  it("rejects a missing summary", () => {
    expect(ReviewResultSchema.safeParse({ findings: [] }).success).toBe(false);
  });
});
