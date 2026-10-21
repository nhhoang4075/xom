/** Signed pagination cursors (spec/05 §4): pure HMAC helper, no database. */
import { describe, expect, test } from "bun:test";
import { decodeCursor, encodeCursor } from "#src/shared/cursor.ts";
import { AppError } from "#src/shared/errors.ts";

const SECRET = "unit-cursor-secret-0123456789abcdef";
const row = { sortKey: "2026-10-01 00:00:00.123456+00", id: "0198a000-0000-7000-8000-000000000001" };

async function codeOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    return e instanceof AppError ? e.code : `other:${String(e)}`;
  }
  return "no error";
}

describe("cursor", () => {
  test("round-trips (sortKey, id)", async () => {
    expect(await decodeCursor(SECRET, "members", await encodeCursor(SECRET, "members", row))).toEqual(row);
  });

  test("changing any single character is validation_failed", async () => {
    const c = await encodeCursor(SECRET, "members", row);
    for (let i = 0; i < c.length; i++) {
      const bad = c.slice(0, i) + (c[i] === "A" ? "B" : "A") + c.slice(i + 1);
      expect(await codeOf(decodeCursor(SECRET, "members", bad))).toBe("validation_failed");
    }
  });

  test("garbage, unsigned and wrong-key cursors are validation_failed", async () => {
    const unsigned = Buffer.from(JSON.stringify([row.sortKey, row.id])).toString("base64url");
    for (const bad of ["", "bogus", "a.b", "a.b.c", unsigned])
      expect(await codeOf(decodeCursor(SECRET, "feed", bad))).toBe("validation_failed");
    const other = await encodeCursor("another-secret-0123456789abcdef0123", "feed", row);
    expect(await codeOf(decodeCursor(SECRET, "feed", other))).toBe("validation_failed");
  });

  test("a cursor of one list is rejected by the other", async () => {
    expect(await codeOf(decodeCursor(SECRET, "feed", await encodeCursor(SECRET, "members", row)))).toBe(
      "validation_failed",
    );
    expect(await codeOf(decodeCursor(SECRET, "members", await encodeCursor(SECRET, "feed", row)))).toBe(
      "validation_failed",
    );
  });
});
