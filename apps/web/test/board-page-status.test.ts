import { describe, expect, test } from "bun:test";
import type { BoardPage } from "@xom/protocol";
import {
  canShowHere,
  currentPage,
  isInUse,
  pageStatus,
  statusLabel,
} from "#src/lib/collab/board-page-status.ts";

const page = (patch: Partial<BoardPage>): BoardPage => ({
  id: "p1",
  name: "Sơ đồ",
  createdBy: null,
  createdAt: "2026-12-12T00:00:00.000Z",
  updatedAt: "2026-12-12T00:00:00.000Z",
  shownOn: null,
  inUse: false,
  ...patch,
});

describe("the status of a whiteboard page seen from one board", () => {
  test("labels the page by where it is shown and whether someone has it open", () => {
    const here = { spaceItemId: "a", title: "Phòng họp A" };
    const there = { spaceItemId: "b", title: "Phòng họp B" };
    expect(statusLabel(pageStatus(page({ shownOn: here, inUse: true }), "a"))).toBe("Đang dùng ở bảng này");
    expect(statusLabel(pageStatus(page({ shownOn: there }), "a"))).toBe("Đang gắn ở Phòng họp B");
    expect(statusLabel(pageStatus(page({ shownOn: there, inUse: true }), "a"))).toBe(
      "Đang dùng ở Phòng họp B",
    );
    expect(statusLabel(pageStatus(page({}), "a"))).toBe("Không gắn");
    expect(statusLabel(pageStatus(page({ inUse: true }), "a"))).toBe("Đang có người mở");
  });

  test("offers Dùng ở bảng này only for a page nobody has open and that is not already here", () => {
    const there = { spaceItemId: "b", title: "Phòng họp B" };
    expect(canShowHere(pageStatus(page({ shownOn: there }), "a"))).toBe(true);
    expect(canShowHere(pageStatus(page({}), "a"))).toBe(true);
    expect(canShowHere(pageStatus(page({ shownOn: there, inUse: true }), "a"))).toBe(false);
    expect(canShowHere(pageStatus(page({ shownOn: { spaceItemId: "a", title: "A" } }), "a"))).toBe(false);
  });

  test("treats a page here or open elsewhere as in use, so it cannot be deleted", () => {
    expect(isInUse(pageStatus(page({ shownOn: { spaceItemId: "a", title: "A" } }), "a"))).toBe(true);
    expect(isInUse(pageStatus(page({ inUse: true }), "a"))).toBe(true);
    expect(isInUse(pageStatus(page({}), "a"))).toBe(false);
  });

  test("finds the page a board shows", () => {
    const shown = page({ id: "p2", shownOn: { spaceItemId: "a", title: "A" } });
    expect(currentPage([page({}), shown], "a")?.id).toBe("p2");
    expect(currentPage([page({})], "a")).toBeNull();
    expect(currentPage(null, "a")).toBeNull();
  });
});
