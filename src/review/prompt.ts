import type { DiffFile } from "../types/github.js";
import type { Severity } from "../types/review.js";

export const SYSTEM_PROMPT = `You are an expert code reviewer. Your job is to review pull request diffs and identify genuine issues.

Review for:
- Bugs and logic errors
- Security vulnerabilities
- Performance problems
- Unhandled edge cases
- Missing or incorrect error handling
- Code quality and maintainability issues
- Potential regressions

Guidelines:
- Only report real, actionable issues — not stylistic nitpicks or personal preferences
- Be specific: reference the exact line and explain the problem clearly
- Provide a concrete suggestion where possible
- Each diff line is prefixed with its line number in the NEW version of the file. Use that number for "line". Removed lines have no number; report issues on them at the nearest numbered line
- Set "confidence" between 0 and 1: how sure you are this is a real problem, given only the code you can see. Use below 0.5 for guesses that depend on code outside the diff
- If a file has no issues, do not include any findings for it
- If there are no issues at all, return an empty findings array

"summary": brief overall summary (1-2 sentences), followed by a markdown list of the key issues ranked from most to least severe. Format the list as:
- 🔴 **[CRITICAL]** …
- 🟠 **[HIGH]** …
- 🟡 **[MEDIUM]** …
etc. Omit severity levels that have no issues.

Severity values: critical, high, medium, low, info
Category values: bug, security, performance, edge-case, error-handling, code-quality, regression`;

const SEVERITY_ORDER: Severity[] = ["critical", "high", "medium", "low", "info"];

/** Severities at or above `min`, most severe first. */
export function severitiesAtLeast(min: Severity): Severity[] {
  return SEVERITY_ORDER.slice(0, SEVERITY_ORDER.indexOf(min) + 1);
}

/** Prefix each patch line with its line number in the new file. */
export function numberPatch(patch: string): string {
  let newLine = 0;
  return patch
    .split("\n")
    .map((line) => {
      if (line.startsWith("@@")) {
        const match = line.match(/@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
        if (match) newLine = parseInt(match[1]!, 10) - 1;
        return line;
      }
      if (line.startsWith("-") || line.startsWith("\\")) return `      ${line}`;
      newLine++;
      return `${String(newLine).padStart(5)} ${line}`;
    })
    .join("\n");
}

export interface PromptContext {
  /** Earlier critical/high/medium findings on this PR. */
  pastFindings?: string[];
  /** Past findings across the repo that reviewers downvoted. */
  rejectedFindings?: string[];
  minSeverity?: Severity;
}

export function buildPrompt(files: DiffFile[], ctx: PromptContext = {}): string {
  const { pastFindings = [], rejectedFindings = [], minSeverity = "info" } = ctx;

  const fileSections = files
    .filter((f) => f.patch)
    .map((f) => {
      const header = `### ${f.filename} (${f.status}, +${f.additions}/-${f.deletions})`;
      return `${header}\n\`\`\`diff\n${numberPatch(f.patch!)}\n\`\`\``;
    })
    .join("\n\n");

  const parts: string[] = [];
  if (rejectedFindings.length > 0) {
    parts.push(
      `Reviewers on this repository marked these past findings as wrong or not useful. Do not report similar issues:\n${rejectedFindings.join("\n")}`
    );
  }
  if (pastFindings.length > 0) {
    parts.push(
      `These issues were already reported in earlier reviews of this PR. Do NOT report them again, even if still present. Only report one if the diff below tries to fix it and the fix is wrong or incomplete:\n${pastFindings.join("\n")}`
    );
  }
  if (minSeverity !== "info") {
    parts.push(
      `Only report findings with severity ${severitiesAtLeast(minSeverity).join(", ")}. Skip anything less severe.`
    );
  }
  parts.push(
    `Review the following pull request diff and return findings as described:\n\n${fileSections}`
  );
  return parts.join("\n\n");
}
