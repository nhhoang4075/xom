import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { runToastAction, ToastStore } from "#src/providers/toast-store.ts";

describe("ToastStore", () => {
  let store: ToastStore;

  beforeEach(() => {
    store = new ToastStore();
  });

  afterEach(() => {
    store.clear();
  });

  test("adds toasts and notifies subscribers", () => {
    let notified = 0;
    const unsubscribe = store.subscribe(() => {
      notified++;
    });

    const id = store.add("Xin chào");
    expect(notified).toBe(1);
    const toasts = store.getToasts();
    expect(toasts).toHaveLength(1);
    expect(toasts[0]?.id).toBe(id);
    expect(toasts[0]?.message).toBe("Xin chào");
    expect(toasts[0]?.kind).toBe("info");

    unsubscribe();
  });

  test("enforces maximum 3 stacked toasts", () => {
    store.add("Toast 1");
    store.add("Toast 2");
    store.add("Toast 3");
    expect(store.getToasts()).toHaveLength(3);

    store.add("Toast 4");
    const toasts = store.getToasts();
    expect(toasts).toHaveLength(3);
    expect(toasts.map((t) => t.message)).toEqual(["Toast 2", "Toast 3", "Toast 4"]);
  });

  test("eviction prioritizes keeping error toasts", () => {
    store.add({ kind: "error", message: "Error 1" });
    store.add({ kind: "info", message: "Info 1" });
    store.add({ kind: "success", message: "Success 1" });
    expect(store.getToasts()).toHaveLength(3);

    // Toast thứ 4: phải đẩy "Info 1" (toast không lỗi cũ nhất) ra, giữ lại "Error 1"
    store.add({ kind: "info", message: "Info 2" });
    const messages = store.getToasts().map((t) => t.message);
    expect(messages).toContain("Error 1");
    expect(messages).not.toContain("Info 1");
    expect(messages).toEqual(["Error 1", "Success 1", "Info 2"]);
  });

  test("eviction drops oldest error toast when all 3 are error toasts", () => {
    store.add({ kind: "error", message: "Error 1" });
    store.add({ kind: "error", message: "Error 2" });
    store.add({ kind: "error", message: "Error 3" });
    expect(store.getToasts()).toHaveLength(3);

    store.add({ kind: "error", message: "Error 4" });
    expect(store.getToasts().map((t) => t.message)).toEqual(["Error 2", "Error 3", "Error 4"]);
  });

  test("coalesces consecutive duplicate toasts and resets dismiss timer", async () => {
    const id1 = store.add({ kind: "success", message: "Đã lưu", timeout: 50 });
    expect(store.getToasts()).toHaveLength(1);

    await new Promise((r) => setTimeout(r, 20));

    // Thêm lại cùng nội dung và kind
    const id2 = store.add({ kind: "success", message: "Đã lưu", timeout: 50 });
    expect(id2).toBe(id1);
    expect(store.getToasts()).toHaveLength(1);

    // Sau 35ms (tổng 55ms kể từ lần 1), toast vẫn còn vì timer đã được reset
    await new Promise((r) => setTimeout(r, 35));
    expect(store.getToasts()).toHaveLength(1);

    // Sau thêm 25ms (tổng 60ms kể từ lần 2), toast mới tự ẩn
    await new Promise((r) => setTimeout(r, 25));
    expect(store.getToasts()).toHaveLength(0);
  });

  test("a persistent duplicate clears an earlier dismiss timer", async () => {
    const id = store.add({ kind: "info", message: "Đã đăng nhập", timeout: 30 });
    store.add({ kind: "info", message: "Đã đăng nhập", timeout: 0 });
    await new Promise((r) => setTimeout(r, 40));

    expect(store.getToasts()).toHaveLength(1);
    expect(store.getToasts()[0]).toMatchObject({ id, timeout: 0 });
  });

  test("auto-dismisses info/success toasts by default but keeps error toasts", async () => {
    store.add({ kind: "info", message: "Info quick", timeout: 30 });
    store.add({ kind: "error", message: "Error stay", timeout: 0 });
    expect(store.getToasts()).toHaveLength(2);

    await new Promise((r) => setTimeout(r, 45));
    const remaining = store.getToasts();
    expect(remaining).toHaveLength(1);
    expect(remaining[0]?.message).toBe("Error stay");
  });

  test("dismiss removes toast and cleans up", () => {
    const id1 = store.add("T1");
    const id2 = store.add("T2");
    expect(store.getToasts()).toHaveLength(2);

    store.dismiss(id1);
    const toasts = store.getToasts();
    expect(toasts).toHaveLength(1);
    expect(toasts[0]?.id).toBe(id2);
  });

  test("action execution followed by dismiss even if onClick throws", async () => {
    const dismissedIds: string[] = [];
    let clicked = false;

    const action = {
      label: "Thử lại",
      onClick: () => {
        clicked = true;
        throw new Error("Lỗi mạng");
      },
    };

    const id = store.add({ kind: "error", message: "Lỗi kết nối", action });
    const toast = store.getToasts()[0];
    expect(toast).toBeDefined();

    try {
      if (!toast?.action) throw new Error("toast action is missing");
      await runToastAction(toast.action, () => {
        dismissedIds.push(id);
        store.dismiss(id);
      });
    } catch {
      // Bỏ qua lỗi ném ra từ onClick
    }

    expect(clicked).toBe(true);
    expect(dismissedIds).toEqual([id]);
    expect(store.getToasts()).toHaveLength(0);
  });

  test("clear removes all toasts and timers", () => {
    store.add("A");
    store.add("B");
    expect(store.getToasts()).toHaveLength(2);

    store.clear();
    expect(store.getToasts()).toHaveLength(0);
  });

  test("getToasts returns the same array until the list changes (useSyncExternalStore snapshot)", () => {
    const empty = store.getToasts();
    expect(store.getToasts()).toBe(empty);

    const id = store.add("A");
    const one = store.getToasts();
    expect(one).not.toBe(empty);
    expect(store.getToasts()).toBe(one);

    // coalescing a duplicate does not change the list, so the snapshot stays the same
    store.add("A");
    expect(store.getToasts()).toBe(one);

    store.dismiss(id);
    expect(store.getToasts()).not.toBe(one);
    expect(store.getToasts()).toHaveLength(0);
  });
});
