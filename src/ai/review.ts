import * as core from "@actions/core";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { createClaudeClient } from "./client.js";
import {
  buildPrompt,
  severitiesAtLeast,
  SYSTEM_PROMPT,
  type PromptContext,
} from "../review/prompt.js";
import { chunkFiles } from "../review/chunker.js";
import { ReviewResultSchema, type ReviewResult } from "../types/review.js";
import type { DiffFile } from "../types/github.js";
import type { ActionInputs } from "../types/inputs.js";

// Models that accept server-side refusal fallbacks (fallbacks: "default").
const FALLBACK_MODELS = /^claude-(fable-5|opus-5|sonnet-5-5)/;

/** Drop findings below the severity floor or confidence threshold. */
export function filterFindings(
  result: ReviewResult,
  inputs: Pick<ActionInputs, "minSeverity" | "minConfidence">
): ReviewResult {
  const allowed = new Set(severitiesAtLeast(inputs.minSeverity));
  return {
    ...result,
    findings: result.findings.filter(
      (f) => allowed.has(f.severity) && f.confidence >= inputs.minConfidence
    ),
  };
}

/**
 * Run the AI review for a set of filtered diff files.
 *
 * Large diffs are split into chunks reviewed in parallel Claude calls.
 * Findings and summaries are merged before returning.
 */
export async function runReview(
  files: DiffFile[],
  inputs: ActionInputs,
  ctx: Omit<PromptContext, "minSeverity"> = {}
): Promise<ReviewResult> {
  const client = createClaudeClient(inputs.anthropicApiKey);
  const chunks = chunkFiles(files);

  if (chunks.length === 0) {
    return { findings: [], summary: "No files to review." };
  }

  const model = inputs.model;
  core.info(`Using model: ${model}`);
  const fallback = FALLBACK_MODELS.test(model)
    ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
    : {};

  const isMultiChunk = chunks.length > 1;
  const results = await Promise.all(
    chunks.map(async (chunk, i) => {
      const label = isMultiChunk ? ` (part ${i + 1}/${chunks.length})` : "";
      const response = await client.beta.messages.parse({
        model,
        max_tokens: inputs.maxTokens,
        system: SYSTEM_PROMPT,
        messages: [
          {
            role: "user",
            content: buildPrompt(chunk, { ...ctx, minSeverity: inputs.minSeverity }),
          },
        ],
        output_config: {
          format: betaZodOutputFormat(ReviewResultSchema),
          // Older models (e.g. Sonnet 4.5) reject effort; effort: none omits it.
          ...(inputs.effort !== "none" ? { effort: inputs.effort } : {}),
        },
        ...fallback,
      });

      if (response.stop_reason === "refusal") {
        throw new Error(
          `Claude declined to review${label}: ${response.stop_details?.explanation ?? "no details"}`
        );
      }
      if (response.stop_reason === "max_tokens") {
        throw new Error(`Claude hit max_tokens (${inputs.maxTokens})${label}. Raise max_tokens.`);
      }
      if (!response.parsed_output) {
        throw new Error(`Claude returned no parseable review${label}`);
      }
      return { result: response.parsed_output, label };
    })
  );

  const merged: ReviewResult = {
    findings: results.flatMap((r) => r.result.findings),
    summary: results
      .map((r, i) => (isMultiChunk ? `[Part ${i + 1}/${chunks.length}] ${r.result.summary}` : r.result.summary))
      .join("\n\n"),
  };
  const kept = filterFindings(merged, inputs);
  const dropped = merged.findings.length - kept.findings.length;
  if (dropped > 0) {
    core.info(`Dropped ${dropped} finding(s) below min_severity/min_confidence.`);
  }
  return kept;
}
