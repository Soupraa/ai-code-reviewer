import type { DiffFile } from "../types/github.js";

// Maximum characters of diff content per Claude call.
// ~150k chars ≈ 37k tokens — leaves ample room for the system prompt and response
// within any current Claude model's context window.
const MAX_CHARS_PER_CHUNK = 150_000;

/**
 * Split a list of files into chunks that each fit within MAX_CHARS_PER_CHUNK.
 * Files are never split across chunks — if a single file exceeds the limit
 * it is placed alone in its own chunk.
 */
export function chunkFiles(files: DiffFile[]): DiffFile[][] {
  if (files.length === 0) return [];

  const chunks: DiffFile[][] = [];
  let currentChunk: DiffFile[] = [];
  let currentSize = 0;

  for (const file of files) {
    const fileSize = (file.patch ?? "").length;

    if (fileSize > MAX_CHARS_PER_CHUNK) {
      // Oversized file: flush the current chunk first, then give this file its own
      if (currentChunk.length > 0) {
        chunks.push(currentChunk);
        currentChunk = [];
        currentSize = 0;
      }
      chunks.push([file]);
      continue;
    }

    if (currentSize + fileSize > MAX_CHARS_PER_CHUNK && currentChunk.length > 0) {
      // Adding this file would exceed the limit — start a new chunk
      chunks.push(currentChunk);
      currentChunk = [];
      currentSize = 0;
    }

    currentChunk.push(file);
    currentSize += fileSize;
  }

  if (currentChunk.length > 0) {
    chunks.push(currentChunk);
  }

  return chunks;
}
