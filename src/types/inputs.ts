import { z } from "zod";

export const ActionInputsSchema = z.object({
  anthropicApiKey: z.string().min(1, "anthropic_api_key is required"),
  githubToken: z.string().min(1, "github_token is required"),
  model: z.string().min(1),
  maxTokens: z.number().int().positive().max(64000),
  excludePatterns: z.array(z.string()),
  skipDrafts: z.boolean(),
  maxFileSizeKb: z.number().int().positive(),
  maxDiffSizeKb: z.number().int().positive(),
  minSeverity: z.enum(["critical", "high", "medium", "low", "info"]),
  minConfidence: z.number().min(0).max(1),
  requestChanges: z.boolean(),
  effort: z.enum(["none", "low", "medium", "high", "xhigh", "max"]),
});

export type ActionInputs = z.infer<typeof ActionInputsSchema>;
