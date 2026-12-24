import { expect, test } from "bun:test";
import { reactionSummaryLabel } from "#src/lib/feed.ts";

test("shows distinct reactor names and remainder across emoji", () => {
  expect(reactionSummaryLabel({ displayNames: ["An", "Bình"], total: 5 })).toBe("An, Bình và 3 người khác");
  expect(reactionSummaryLabel({ displayNames: ["An"], total: 1 })).toBe("An");
  expect(reactionSummaryLabel({ displayNames: ["An", "Bình"], total: 2 })).toBe("An, Bình");
  expect(reactionSummaryLabel({ displayNames: [], total: 0 })).toBeNull();
  expect(reactionSummaryLabel(undefined)).toBeNull();
});
