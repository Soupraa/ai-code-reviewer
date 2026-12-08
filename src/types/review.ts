import { z } from "zod";

export const SeveritySchema = z.enum([
  "critical",
  "high",
  "medium",
  "low",
  "info",
]);

export const CategorySchema = z.enum([
  "bug",
  "security",
  "performance",
  "edge-case",
  "error-handling",
  "code-quality",
  "regression",
]);

export const ReviewFindingSchema = z.object({
  file: z.string(),
  line: z.number().int().positive(),
  severity: SeveritySchema,
  category: CategorySchema,
  message: z.string(),
  suggestion: z.string().optional(),
  confidence: z.number(),
});

export const ReviewResultSchema = z.object({
  findings: z.array(ReviewFindingSchema),
  summary: z.string(),
});

export type Severity = z.infer<typeof SeveritySchema>;
export type Category = z.infer<typeof CategorySchema>;
export type ReviewFinding = z.infer<typeof ReviewFindingSchema>;
export type ReviewResult = z.infer<typeof ReviewResultSchema>;
