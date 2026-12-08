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

const baseline = new Map(
  read("scripts/comment-baseline.txt")
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [file = "", count = ""] = line.split(" ");
      return [file, Number(count)] as const;
    }),
);

const counts = new Map(
  sources.flatMap((file) => {
    const count = findComments(read(file), file).filter((comment) => !comment.kept).length;
    return count > 0 ? [[file, count] as const] : [];
  }),
);

describe("no code comments", () => {
  test("only files in the baseline still have comments", () => {
    expect(sources.length).toBeGreaterThan(100);
    expect([...counts.keys()].filter((file) => !baseline.has(file))).toEqual([]);
  });

  test("a baseline file never gains comments", () => {
    expect(
      [...counts].filter(([file, count]) => count > (baseline.get(file) ?? 0)).map(([file]) => file),
    ).toEqual([]);
  });

  test("the baseline lists no file that is clean, gone or has fewer comments", () => {
    const stale = [...baseline].filter(([file, count]) => counts.get(file) !== count);
    expect(stale.map(([file]) => file)).toEqual([]);
  });
});
