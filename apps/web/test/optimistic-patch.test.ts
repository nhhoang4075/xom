import { describe, expect, test } from "bun:test";
import { MutationObserver, QueryClient } from "@tanstack/react-query";
import { deepMerge } from "@xom/protocol";
import { ApiError } from "#src/lib/api/client.ts";
import {
  computeDisplayValue,
  failureToast,
  isConflictError,
  type PatchVariables,
  type PendingChange,
  patchMutationOptions,
  removePending,
} from "#src/lib/optimistic-patch.ts";

type Settings = { revision: number; theme: string; locale: string };
type Patch = Partial<Omit<Settings, "revision">>;
type Request = { patch: Patch; revision: number };

const KEY = ["me", "settings"];
const apply = (base: Settings, patch: Patch): Settings => deepMerge(base, patch);

function defer<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

/** Server giả: mỗi PATCH chờ test cho phép trả lời; `revision` tăng mỗi lần lưu thành công (spec 05: 409 nếu lệch). */
function fakeServer(initial: Settings) {
  let current = initial;
  const requests: Request[] = [];
  const gates: Array<ReturnType<typeof defer<Settings>>> = [];
  let reloads = 0;
  const reloadResult: { next: Settings | null } = { next: null };
  return {
    requests,
    gates,
    get reloads() {
      return reloads;
    },
    setCurrent(s: Settings) {
      current = s;
    },
    reload: async () => {
      reloads++;
      return reloadResult.next ?? current;
    },
    save: (patch: Patch, server: Settings) => {
      requests.push({ patch, revision: server.revision });
      const gate = defer<Settings>();
      gates.push(gate);
      return gate.promise;
    },
    /** Server nhận patch: áp, tăng revision, trả bản đầy đủ. */
    accept(i: number, patch: Patch) {
      current = { ...apply(current, patch), revision: current.revision + 1 };
      gates[i]?.resolve(current);
    },
  };
}

/** Dựng hạ tầng giống hook: observer + danh sách đang chờ + ghi lại toast/lỗi. */
function setup(server: ReturnType<typeof fakeServer>, initial: Settings) {
  const qc = new QueryClient();
  qc.setQueryData(KEY, initial);
  let pending: PendingChange<Patch>[] = [];
  let nextId = 1;
  const saved: Patch[] = [];
  const failed: Patch[] = [];
  const observer = new MutationObserver<Settings, unknown, PatchVariables<Patch>>(
    qc,
    patchMutationOptions<Settings, Patch>(
      qc,
      { queryKey: KEY, save: server.save, reload: server.reload },
      {
        onSaved: (vars) => saved.push(vars.patch),
        onFailed: (vars) => failed.push(vars.patch),
        onSettled: (vars) => {
          pending = removePending(pending, vars.id);
        },
      },
    ),
  );
  return {
    qc,
    saved,
    failed,
    display: () => computeDisplayValue(qc.getQueryData<Settings>(KEY), pending, apply),
    update(patch: Patch) {
      const change = { id: nextId++, patch };
      pending = [...pending, change];
      void observer.mutate(change).catch(() => {});
    },
  };
}

const INITIAL: Settings = { revision: 3, theme: "light", locale: "vi" };

describe("lưu optimistic trên TanStack Query (spec 10 §6.3)", () => {
  test("luật 1, 2: bấm nhanh hai lần, hai PATCH nối tiếp, mỗi cái chỉ phần vừa đổi, response cũ không ghi đè", async () => {
    const server = fakeServer(INITIAL);
    const h = setup(server, INITIAL);

    h.update({ theme: "dark" });
    h.update({ locale: "en" });
    // Hiển thị đổi ngay, trước khi server trả lời.
    expect(h.display()).toEqual({ revision: 3, theme: "dark", locale: "en" });

    await tick();
    // Chỉ request đầu đã đi; request hai chờ (nối tiếp nhờ scope).
    expect(server.requests).toEqual([{ patch: { theme: "dark" }, revision: 3 }]);

    server.accept(0, { theme: "dark" });
    await tick();
    // Response của request đầu về: vẫn thấy cả hai thay đổi, locale không nháy về "vi".
    expect(h.display()).toEqual({ revision: 4, theme: "dark", locale: "en" });
    // Request hai chỉ có phần vừa đổi, revision lấy từ bản server (response của request đầu), không từ giá trị hiển thị.
    expect(server.requests).toEqual([
      { patch: { theme: "dark" }, revision: 3 },
      { patch: { locale: "en" }, revision: 4 },
    ]);

    server.accept(1, { locale: "en" });
    await tick();
    expect(h.display()).toEqual({ revision: 5, theme: "dark", locale: "en" });
    expect(h.saved).toEqual([{ theme: "dark" }, { locale: "en" }]);
    expect(h.failed).toEqual([]);
  });

  test("luật 4: lỗi trả đúng phần đó về như cũ, giữ thay đổi khác, báo lỗi", async () => {
    const server = fakeServer(INITIAL);
    const h = setup(server, INITIAL);

    h.update({ theme: "dark" });
    h.update({ locale: "en" });
    await tick();
    server.gates[0]?.reject(new ApiError(500, "internal", "lỗi"));
    await tick();

    // theme trả về "light"; locale (còn đang chờ) giữ nguyên.
    expect(h.display()).toEqual({ revision: 3, theme: "light", locale: "en" });
    expect(h.failed).toEqual([{ theme: "dark" }]);

    // Request hai vẫn chạy, với revision của bản server (chưa đổi vì request một lỗi).
    expect(server.requests[1]).toEqual({ patch: { locale: "en" }, revision: 3 });
    server.accept(1, { locale: "en" });
    await tick();
    expect(h.display()).toEqual({ revision: 4, theme: "light", locale: "en" });
  });

  test("luật 4: toast lỗi không tự ẩn, đúng chữ, có nút Thử lại gọi lại hàm lưu", () => {
    let retried = 0;
    const toast = failureToast(() => {
      retried++;
    });
    expect(typeof toast).toBe("object");
    if (typeof toast === "string") throw new Error("expected object");
    expect(toast.kind).toBe("error");
    expect(toast.timeout).toBeUndefined(); // lỗi mặc định không tự ẩn (ToastStore)
    expect(toast.message).toBe("Lưu thất bại");
    expect(toast.action?.label).toBe("Thử lại");
    toast.action?.onClick();
    expect(retried).toBe(1);
  });

  test("toast lỗi dùng được thông báo cụ thể từ server", () => {
    const toast = failureToast(() => {}, "Chỉ ghim được tối đa 5 xóm.");
    expect(typeof toast).toBe("object");
    if (typeof toast === "string") throw new Error("expected object");
    expect(toast.message).toBe("Chỉ ghim được tối đa 5 xóm.");
    expect(toast.action?.label).toBe("Thử lại");
  });

  test("luật 6: 409 thì tải bản mới, áp lại thay đổi đang chờ một lần", async () => {
    const server = fakeServer(INITIAL);
    const h = setup(server, INITIAL);
    // Máy khác đã sửa: server ở revision 7 với locale khác.
    server.setCurrent({ revision: 7, theme: "light", locale: "en" });

    h.update({ theme: "dark" });
    await tick();
    expect(server.requests[0]).toEqual({ patch: { theme: "dark" }, revision: 3 });
    server.gates[0]?.reject(new ApiError(409, "conflict", "lệch revision"));
    await tick();

    // Đã tải bản mới và gửi lại đúng một lần với revision mới.
    expect(server.reloads).toBe(1);
    expect(server.requests[1]).toEqual({ patch: { theme: "dark" }, revision: 7 });
    server.accept(1, { theme: "dark" });
    await tick();
    expect(h.display()).toEqual({ revision: 8, theme: "dark", locale: "en" });
    expect(h.saved).toEqual([{ theme: "dark" }]);
    expect(h.failed).toEqual([]);
  });

  test("luật 6: lần hai vẫn 409 thì xử lý như luật 4, không thử lần ba", async () => {
    const server = fakeServer(INITIAL);
    const h = setup(server, INITIAL);
    server.setCurrent({ revision: 7, theme: "light", locale: "en" });

    h.update({ theme: "dark" });
    await tick();
    server.gates[0]?.reject(new ApiError(409, "conflict", "lệch"));
    await tick();
    server.gates[1]?.reject(new ApiError(409, "conflict", "lệch"));
    await tick();

    expect(server.requests).toHaveLength(2);
    expect(server.reloads).toBe(1);
    expect(h.failed).toEqual([{ theme: "dark" }]);
    expect(h.saved).toEqual([]);
    // Trả về như cũ: bản server mới tải về, không còn thay đổi chờ.
    expect(h.display()).toEqual({ revision: 7, theme: "light", locale: "en" });
  });
});

describe("hàm thuần", () => {
  test("computeDisplayValue áp thay đổi chờ theo thứ tự; chưa có bản server thì undefined", () => {
    const pending: PendingChange<Patch>[] = [
      { id: 1, patch: { theme: "dark" } },
      { id: 2, patch: { theme: "light", locale: "en" } },
    ];
    expect(computeDisplayValue(INITIAL, pending, apply)).toEqual({
      revision: 3,
      theme: "light",
      locale: "en",
    });
    expect(computeDisplayValue(undefined, pending, apply)).toBeUndefined();
  });

  test("isConflictError nhận 409 và code conflict", () => {
    expect(isConflictError(new ApiError(409, "x", "m"))).toBe(true);
    expect(isConflictError(new ApiError(400, "conflict", "m"))).toBe(true);
    expect(isConflictError(new ApiError(500, "internal", "m"))).toBe(false);
    expect(isConflictError(null)).toBe(false);
  });
});
