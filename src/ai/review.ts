import * as core from "@actions/core";
import { createClaudeClient } from "./client.js";
import { buildPrompt, SYSTEM_PROMPT } from "../review/prompt.js";
import { chunkFiles } from "../review/chunker.js";
import {
  ReviewResultSchema,
  ReviewFindingSchema,
  type ReviewFinding,
  type ReviewResult,
} from "../types/review.js";
import type { DiffFile } from "../types/github.js";
import type { ActionInputs } from "../types/inputs.js";

/**
 * Parse and validate the raw text returned by Claude.
 *
 * Claude is instructed to return bare JSON, but may occasionally wrap it in
 * a markdown code fence. We strip the fence before parsing.
 *
 * If the top-level structure is invalid we attempt to salvage individual
 * findings that do parse correctly, so a single malformed entry doesn't
 * discard the whole review.
 */
function parseClaudeResponse(raw: string): ReviewResult {
  const cleaned = raw
    .replace(/^```(?:json)?\s*/m, "")
    .replace(/\s*```\s*$/m, "")
    .trim();

  const json: unknown = JSON.parse(cleaned);

  const strict = ReviewResultSchema.safeParse(json);
  if (strict.success) return strict.data;

  // Salvage mode: parse findings individually
  const findings: ReviewFinding[] = [];
  if (
    typeof json === "object" &&
    json !== null &&
    "findings" in json &&
    Array.isArray((json as { findings: unknown }).findings)
  ) {
    for (const item of (json as { findings: unknown[] }).findings) {
      const result = ReviewFindingSchema.safeParse(item);
      if (result.success) findings.push(result.data);
    }
  }

  const summary =
    typeof json === "object" &&
    json !== null &&
    "summary" in json &&
    typeof (json as { summary: unknown }).summary === "string"
      ? (json as { summary: string }).summary
      : "Review completed.";

  return { findings, summary };
}

/**
 * Run the AI review for a set of filtered diff files.
 *
 * Large diffs are automatically split into chunks and reviewed in separate
 * Claude calls. Findings and summaries are merged before returning.
 */
export async function runReview(
  files: DiffFile[],
  inputs: ActionInputs
): Promise<ReviewResult> {
  const client = createClaudeClient(inputs.anthropicApiKey);
  const chunks = chunkFiles(files);

  if (chunks.length === 0) {
    return { findings: [], summary: "No files to review." };
  }

  const allFindings: ReviewFinding[] = [];
  const summaries: string[] = [];

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i]!;
    const isMultiChunk = chunks.length > 1;
    const label = isMultiChunk ? ` (part ${i + 1}/${chunks.length})` : "";

    if (isMultiChunk) {
      core.info(`Requesting Claude review (chunk ${i + 1}/${chunks.length})…`);
    }

    const response = await client.messages.create({
      model: inputs.model,
      max_tokens: inputs.maxTokens,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: buildPrompt(chunk) }],
    });

    const textBlock = response.content.find((b) => b.type === "text");
    if (!textBlock || textBlock.type !== "text") {
      throw new Error(`Claude returned no text content${label}`);
    }

    let result: ReviewResult;
    try {
      result = parseClaudeResponse(textBlock.text);
    } catch (err) {
      const preview = textBlock.text.slice(0, 300);
      throw new Error(
        `Failed to parse Claude response${label}: ${err instanceof Error ? err.message : String(err)}\n\nResponse preview:\n${preview}`
      );
    }

    allFindings.push(...result.findings);
    summaries.push(
      isMultiChunk ? `[Part ${i + 1}/${chunks.length}] ${result.summary}` : result.summary
    );
  }

  return {
    findings: allFindings,
    summary: summaries.join("\n\n"),
  };
}
