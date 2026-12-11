import { describe, expect, test } from "bun:test";
import {
  canShowHere,
  createPage,
  type DemoState,
  deletePage,
  duplicatePage,
  PAGE_LIMIT,
  renamePage,
  seedPages,
  showHere,
  statusLabel,
  statusOf,
} from "#src/lib/collab/demo-pages.ts";

describe("the page rules of the demo", () => {
  test("labels a page by where it is shown and whether someone has it open", () => {
    const state = seedPages();
    expect(statusLabel(statusOf(state, "a", "p1"))).toBe("Đang dùng ở bảng này");
    expect(statusLabel(statusOf(state, "a", "p2"))).toBe("Đang gắn ở Phòng họp B");
    expect(statusLabel(statusOf({ ...state, elsewhereOpen: true }, "a", "p2"))).toBe(
      "Đang dùng ở Phòng họp B",
    );
    expect(statusLabel(statusOf(state, "a", "p3"))).toBe("Không gắn");
  });

  test("offers Dùng ở bảng này only for a page nobody has open", () => {
    const state = seedPages();
    expect(canShowHere(statusOf(state, "a", "p3"))).toBe(true);
    expect(canShowHere(statusOf(state, "a", "p2"))).toBe(true);
    expect(canShowHere(statusOf({ ...state, elsewhereOpen: true }, "a", "p2"))).toBe(false);
    expect(canShowHere(statusOf(state, "a", "p1"))).toBe(false);
  });

  test("taking an attached page leaves the other board without a page", () => {
    const { state } = showHere(seedPages(), "a", "p2");
    expect(state.shown).toEqual({ a: "p2", b: null });
  });

  test("refuses to take a page that someone has open", () => {
    const busy = { ...seedPages(), elsewhereOpen: true };
    const outcome = showHere(busy, "a", "p2");
    expect(outcome.state).toBe(busy);
    expect(outcome.message).toContain("Phòng họp B");
  });

  test("duplicates a page in use as an independent copy that is shown nowhere", () => {
    const busy = { ...seedPages(), elsewhereOpen: true };
    const { state } = duplicatePage(busy, "p2");
    const copy = state.pages.at(-1);
    expect(copy?.name).toBe("Ý tưởng buổi họp (bản sao)");
    expect(statusLabel(statusOf(state, "a", copy?.id ?? ""))).toBe("Không gắn");
    expect(state.shown).toEqual(busy.shown);
  });

  test("refuses to delete a page in use and frees the board of a deleted attached page", () => {
    expect(deletePage(seedPages(), "a", "p1").message).not.toBeNull();
    expect(deletePage({ ...seedPages(), elsewhereOpen: true }, "a", "p2").message).not.toBeNull();
    const { state, message } = deletePage(seedPages(), "a", "p2");
    expect(message).toBeNull();
    expect(state.pages.some((page) => page.id === "p2")).toBe(false);
    expect(state.shown.b).toBeNull();
  });

  test("stops at the page limit for new pages and copies", () => {
    let state: DemoState = seedPages();
    while (state.pages.length < PAGE_LIMIT) state = createPage(state).state;
    expect(state.pages.length).toBe(PAGE_LIMIT);
    expect(createPage(state).message).toContain(String(PAGE_LIMIT));
    expect(duplicatePage(state, "p1").message).toContain(String(PAGE_LIMIT));
    expect(createPage(state).state).toBe(state);
  });

  test("renames with a trimmed non-empty name", () => {
    expect(renamePage(seedPages(), "p3", "  Kế hoạch mới ").state.pages[2]?.name).toBe("Kế hoạch mới");
    expect(renamePage(seedPages(), "p3", "   ").message).not.toBeNull();
  });
});
