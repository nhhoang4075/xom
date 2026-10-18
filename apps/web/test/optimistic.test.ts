import { describe, expect, test } from "bun:test";
import { deepMerge } from "@xom/protocol";
import { OptimisticQueue } from "#src/lib/optimistic.ts";

function defer<T>() {
  let resolve!: (val: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("OptimisticQueue", () => {
  test("A rồi B nhanh, response A về trước: B không nháy", async () => {
    type State = { theme: string; locale: string };
    type Patch = Partial<State>;

    const defA = defer<State>();
    const defB = defer<State>();
    const savedCalls: Patch[] = [];

    const queue = new OptimisticQueue<State, Patch>({
      value: { theme: "light", locale: "vi" },
      apply: (curr, patch) => deepMerge(curr, patch),
      save: async (patch) => {
        savedCalls.push(patch);
        if (patch.theme) return defA.promise;
        return defB.promise;
      },
    });

    // Ban đầu
    expect(queue.getValue()).toEqual({ theme: "light", locale: "vi" });

    // Cập nhật A rồi B nhanh
    queue.update({ theme: "dark" });
    expect(queue.getValue()).toEqual({ theme: "dark", locale: "vi" });

    queue.update({ locale: "en" });
    // Giá trị hiển thị ngay lập tức gộp cả A và B
    expect(queue.getValue()).toEqual({ theme: "dark", locale: "en" });

    // Response A về trước (chưa có locale của B)
    defA.resolve({ theme: "dark", locale: "vi" });
    // Chờ microtask để queue xử lý xong A
    await Promise.resolve();
    await Promise.resolve();

    // B không bị nháy về "vi", vẫn giữ "en" vì B còn đang chờ
    expect(queue.getValue()).toEqual({ theme: "dark", locale: "en" });

    // Response B về
    defB.resolve({ theme: "dark", locale: "en" });
    await queue.flush();

    expect(queue.getValue()).toEqual({ theme: "dark", locale: "en" });
    expect(queue.getPending().length).toBe(0);
    expect(savedCalls).toEqual([{ theme: "dark" }, { locale: "en" }]);
  });

  test("B lỗi: chỉ B bị trả về, A vẫn giữ", async () => {
    type State = { a: number; b: number };
    type Patch = Partial<State>;

    let errorHandled: unknown = null;
    let retryFn: (() => void) | null = null;

    const queue = new OptimisticQueue<State, Patch>({
      value: { a: 1, b: 1 },
      apply: (curr, patch) => deepMerge(curr, patch),
      save: async (patch) => {
        if (patch.b !== undefined) {
          throw new Error("Lỗi mạng khi lưu B");
        }
        return { a: patch.a ?? 1, b: 1 };
      },
      onError: (err, _patch, retry) => {
        errorHandled = err;
        retryFn = retry;
      },
    });

    queue.update({ a: 2 });
    queue.update({ b: 2 });
    expect(queue.getValue()).toEqual({ a: 2, b: 2 });

    await queue.flush();

    // B lỗi nên chỉ B bị rollback về 1, A vẫn giữ 2
    expect(queue.getValue()).toEqual({ a: 2, b: 1 });
    expect(errorHandled).toBeInstanceOf(Error);
    expect((errorHandled as Error).message).toBe("Lỗi mạng khi lưu B");

    // Thử lại bằng retryFn
    expect(retryFn).not.toBeNull();
  });

  test("409 rồi áp lại thành công", async () => {
    type State = { count: number; rev: number; extra?: string };
    type Patch = Partial<State>;

    let attempts = 0;
    let reloaded = false;
    let savedResult: State | null = null;

    const queue = new OptimisticQueue<State, Patch>({
      value: { count: 1, rev: 1 },
      apply: (curr, patch) => deepMerge(curr, patch),
      save: async (patch) => {
        attempts++;
        if (attempts === 1) {
          const err = new Error("Conflict");
          (err as unknown as { status: number; code: string }).status = 409;
          (err as unknown as { status: number; code: string }).code = "conflict";
          throw err;
        }
        return { count: patch.count ?? 1, rev: 3, extra: "from_other_device" };
      },
      reload: async () => {
        reloaded = true;
        return { count: 1, rev: 2, extra: "from_other_device" };
      },
      onSaved: (_patch, res) => {
        savedResult = res;
      },
    });

    queue.update({ count: 2 });
    expect(queue.getValue()).toEqual({ count: 2, rev: 1 });

    await queue.flush();

    expect(attempts).toBe(2);
    expect(reloaded).toBe(true);
    expect<State | null>(savedResult).toEqual({ count: 2, rev: 3, extra: "from_other_device" });
    expect(queue.getValue()).toEqual({ count: 2, rev: 3, extra: "from_other_device" });
  });

  test("409 hai lần thì báo lỗi", async () => {
    type State = { count: number; rev: number };
    type Patch = Partial<State>;

    let attempts = 0;
    let reloadCount = 0;
    let errorCaught: unknown = null;

    const queue = new OptimisticQueue<State, Patch>({
      value: { count: 1, rev: 1 },
      apply: (curr, patch) => deepMerge(curr, patch),
      save: async () => {
        attempts++;
        const err = new Error("Conflict always");
        (err as unknown as { status: number; code: string }).status = 409;
        (err as unknown as { status: number; code: string }).code = "conflict";
        throw err;
      },
      reload: async () => {
        reloadCount++;
        return { count: 1, rev: reloadCount + 1 };
      },
      onError: (err) => {
        errorCaught = err;
      },
    });

    queue.update({ count: 2 });
    expect(queue.getValue()).toEqual({ count: 2, rev: 1 });

    await queue.flush();

    // Thử 1 lần đầu + 1 lần retry sau reload = 2 lần
    expect(attempts).toBe(2);
    expect(reloadCount).toBe(1);
    expect(errorCaught).not.toBeNull();
    // Bị rollback về bản server fresh từ reload
    expect(queue.getValue()).toEqual({ count: 1, rev: 2 });
  });

  test("reset đặt lại giá trị ban đầu và save quản lý serverValue duy nhất", async () => {
    type State = { text: string };
    type Patch = Partial<State>;

    const queue = new OptimisticQueue<State | null, Patch>({
      value: null,
      apply: (curr, patch) => (curr ? deepMerge(curr, patch) : curr),
      save: async (patch) => ({ text: patch.text ?? "" }),
    });

    expect(queue.getValue()).toBeNull();

    // Nạp dữ liệu lần đầu qua reset
    queue.reset({ text: "initial" });
    expect(queue.getValue()).toEqual({ text: "initial" });

    // Lưu patch và xác nhận serverValue cập nhật tự động từ kết quả save
    queue.update({ text: "updated" });
    expect(queue.getValue()).toEqual({ text: "updated" });

    await queue.flush();
    expect(queue.getValue()).toEqual({ text: "updated" });
    expect(queue.getServerValue()).toEqual({ text: "updated" });
  });
});
