import { describe, expect, test } from "bun:test";
import {
  BOARD_PAGE_NAME_MAX,
  canAddBoardPage,
  defaultBoardPageName,
  duplicateBoardPageName,
  MAX_BOARD_PAGES_PER_SPACE,
  normalizeBoardPageName,
} from "#src/rules/board-page.ts";

describe("board page rules (spec/06 board_pages, spec/02 whiteboard pages)", () => {
  test("a xóm keeps at most 30 pages", () => {
    expect(MAX_BOARD_PAGES_PER_SPACE).toBe(30);
    expect(canAddBoardPage(29)).toBe(true);
    expect(canAddBoardPage(30)).toBe(false);
  });

  test("a name is 1 to 60 characters after trimming", () => {
    expect(normalizeBoardPageName("  Ý tưởng  ")).toBe("Ý tưởng");
    expect(normalizeBoardPageName("   ")).toBeNull();
    expect(normalizeBoardPageName("a".repeat(60))).toHaveLength(60);
    expect(normalizeBoardPageName("a".repeat(61))).toBeNull();
    expect(BOARD_PAGE_NAME_MAX).toBe(60);
  });

  test("a copy is named '<name> (bản sao)' and still fits 60 characters", () => {
    expect(duplicateBoardPageName("Kế hoạch")).toBe("Kế hoạch (bản sao)");
    const long = duplicateBoardPageName("a".repeat(60));
    expect(long.length).toBeLessThanOrEqual(60);
    expect(long.endsWith(" (bản sao)")).toBe(true);
  });

  test("the migrated pages are named Trang 1, Trang 2", () => {
    expect(defaultBoardPageName(1)).toBe("Trang 1");
  });
});
