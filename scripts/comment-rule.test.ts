import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { findComments } from "./strip-comments.ts";

const root = join(import.meta.dir, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const GENERATED = /^(contracts|docs|packages\/db\/drizzle)\//;

const sources = Bun.spawnSync(
  ["git", "ls-files", "--cached", "--others", "--exclude-standard", "*.ts", "*.tsx"],
  { cwd: root },
)
  .stdout.toString()
  .split("\n")
  .filter((file) => file && !GENERATED.test(file) && existsSync(join(root, file)));

const baseline = new Set(read("scripts/comment-baseline.txt").split("\n").filter(Boolean));

const commented = sources.flatMap((file) =>
  findComments(read(file), file).some((comment) => !comment.kept) ? [file] : [],
);

describe("no code comments", () => {
  test("only files in the baseline still have comments", () => {
    expect(sources.length).toBeGreaterThan(100);
    expect(commented.filter((file) => !baseline.has(file))).toEqual([]);
  });

  test("the baseline lists no file that is already clean or gone", () => {
    const still = new Set(commented);
    expect([...baseline].filter((file) => !still.has(file))).toEqual([]);
  });
});
