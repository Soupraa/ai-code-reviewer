import type { DiffFile } from "../types/github.js";

// Files excluded by default regardless of user configuration.
// Patterns support: exact filenames, *.ext, dir/**, and combinations.
const DEFAULT_EXCLUDE_PATTERNS: string[] = [
  // Lock files
  "package-lock.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "npm-shrinkwrap.json",
  "bun.lockb",
  "Gemfile.lock",
  "poetry.lock",
  "Cargo.lock",
  "composer.lock",
  // Minified assets
  "*.min.js",
  "*.min.css",
  // Source maps
  "*.map",
  // Snapshot files
  "*.snap",
  // GitHub Actions workflow files (this action should not review its own config)
  ".github/**",
  // Common generated output directories
  "dist/**",
  "build/**",
  "out/**",
  ".next/**",
  ".nuxt/**",
  "coverage/**",
  "__pycache__/**",
];

export interface ExcludedFile {
  filename: string;
  reason: string;
}

export interface FilteredDiff {
  files: DiffFile[];
  excluded: ExcludedFile[];
}

/**
 * Convert a glob pattern to a RegExp.
 * Supports: exact match, *.ext, dir/**, path/to/*.ext
 */
function globToRegex(pattern: string): RegExp {
  const regexStr = pattern
    .split("**")
    .map((segment) =>
      segment
        .replace(/[.+^${}()|[\]\\]/g, "\\$&")
        .replace(/\*/g, "[^/]*")
        .replace(/\?/g, "[^/]")
    )
    .join(".*");
  return new RegExp(`^${regexStr}$`);
}

function matchesGlob(filename: string, pattern: string): boolean {
  // Always test the full path
  if (globToRegex(pattern).test(filename)) return true;

  // For patterns without a path separator, also test against the basename
  if (!pattern.includes("/")) {
    const basename = filename.split("/").pop() ?? filename;
    if (basename !== filename && globToRegex(pattern).test(basename))
      return true;
  }

  return false;
}

export function filterFiles(
  files: DiffFile[],
  options: {
    excludePatterns: string[];
    maxFileSizeKb: number;
    maxDiffSizeKb: number;
  }
): FilteredDiff {
  const allPatterns = [
    ...DEFAULT_EXCLUDE_PATTERNS,
    ...options.excludePatterns.filter(Boolean),
  ];

  const result: DiffFile[] = [];
  const excluded: ExcludedFile[] = [];
  let totalDiffSizeKb = 0;

  for (const file of files) {
    // Skip deleted files — nothing to review
    if (file.status === "removed") {
      excluded.push({ filename: file.filename, reason: "file deleted" });
      continue;
    }

    // Skip files with no patch (binary files, or files with only mode changes)
    if (!file.patch) {
      excluded.push({
        filename: file.filename,
        reason: "no diff available (binary or mode-only change)",
      });
      continue;
    }

    // Check against exclusion glob patterns
    const matchedPattern = allPatterns.find((p) =>
      matchesGlob(file.filename, p)
    );
    if (matchedPattern) {
      excluded.push({
        filename: file.filename,
        reason: `matches exclusion pattern: ${matchedPattern}`,
      });
      continue;
    }

    // Per-file size limit
    const fileSizeKb = Buffer.byteLength(file.patch, "utf8") / 1024;
    if (fileSizeKb > options.maxFileSizeKb) {
      excluded.push({
        filename: file.filename,
        reason: `patch size ${fileSizeKb.toFixed(1)}KB exceeds limit of ${options.maxFileSizeKb}KB`,
      });
      continue;
    }

    // Total diff size limit — once reached, skip all remaining files
    if (totalDiffSizeKb + fileSizeKb > options.maxDiffSizeKb) {
      excluded.push({
        filename: file.filename,
        reason: `total diff size limit of ${options.maxDiffSizeKb}KB reached`,
      });
      continue;
    }

    totalDiffSizeKb += fileSizeKb;
    result.push(file);
  }

  return { files: result, excluded };
}
