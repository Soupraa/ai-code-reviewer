import { describe, it, expect } from "vitest";
import { chunkFiles } from "../src/review/chunker.js";
import { makeDiffFile } from "./fixtures/diffs.js";

const LIMIT = 150_000;

describe("chunkFiles", () => {
  it("returns empty array for empty input", () => {
    expect(chunkFiles([])).toEqual([]);
  });

  it("puts files that fit within the limit into one chunk", () => {
    const a = makeDiffFile({ filename: "a.ts", patch: "x".repeat(50_000) });
    const b = makeDiffFile({ filename: "b.ts", patch: "y".repeat(50_000) });
    const chunks = chunkFiles([a, b]);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toHaveLength(2);
  });

  it("splits files that together exceed the limit into separate chunks", () => {
    const a = makeDiffFile({ filename: "a.ts", patch: "x".repeat(100_000) });
    const b = makeDiffFile({ filename: "b.ts", patch: "y".repeat(100_000) });
    const chunks = chunkFiles([a, b]);
    expect(chunks).toHaveLength(2);
    expect(chunks[0]).toEqual([a]);
    expect(chunks[1]).toEqual([b]);
  });

  it("keeps a file at exactly the limit in one chunk", () => {
    const file = makeDiffFile({ filename: "exact.ts", patch: "x".repeat(LIMIT) });
    const chunks = chunkFiles([file]);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toHaveLength(1);
  });

  it("gives an oversized file its own chunk and flushes the preceding chunk first", () => {
    const small = makeDiffFile({ filename: "small.ts", patch: "x".repeat(1_000) });
    const big = makeDiffFile({ filename: "big.ts", patch: "x".repeat(LIMIT + 1) });
    const chunks = chunkFiles([small, big]);
    expect(chunks).toHaveLength(2);
    expect(chunks[0]).toEqual([small]);
    expect(chunks[1]).toEqual([big]);
  });

  it("gives an oversized file its own chunk when it is first", () => {
    const big = makeDiffFile({ filename: "big.ts", patch: "x".repeat(LIMIT + 1) });
    const small = makeDiffFile({ filename: "small.ts", patch: "x".repeat(1_000) });
    const chunks = chunkFiles([big, small]);
    expect(chunks).toHaveLength(2);
    expect(chunks[0]).toEqual([big]);
    expect(chunks[1]).toEqual([small]);
  });
});
