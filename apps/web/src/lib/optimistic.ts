/**
 * Helper dùng chung cho lưu optimistic trên web (spec/10-ui.md §6.3).
 * Quản lý hàng đợi tuần tự cho các thao tác lưu optimistic:
 * - Áp patch lạc quan ngay lập tức lên giao diện (không chờ mạng).
 * - Các request chạy nối tiếp (FIFO).
 * - Khi request cũ hoàn thành, kết quả từ server được áp tiếp với các patch mới hơn đang chờ (chống nháy giao diện).
 * - Khi lỗi: loại bỏ đúng patch lỗi, khôi phục giá trị trước đó, và gọi `onError` kèm callback `retry`.
 * - Khi gặp lỗi 409 conflict: nếu có `reload`, tải lại bản fresh từ server và thử áp lại patch 1 lần. Nếu lần 2 vẫn lỗi thì báo lỗi.
 */
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { ApiError } from "./api.ts";

/** Tuỳ chọn của {@link useOptimisticResource} / {@link OptimisticQueue}: `T` là tài nguyên (bản server), `P` là một thay đổi (patch). */
export interface OptimisticResourceOptions<T, P> {
  /** Bản server gần nhất (hoặc null/undefined khi chưa tải xong). */
  value: T;
  /** Hàm áp một thay đổi lên giá trị hiện tại. */
  apply: (base: T, patch: P) => T;
  /** Hàm gọi API lưu thay đổi, trả về bản server mới. */
  save: (patch: P) => Promise<T>;
  /** Hàm tải lại bản mới nhất từ server khi gặp lỗi 409 conflict. */
  reload?: () => Promise<T>;
  /** Callback khi lưu thất bại (sau khi đã thử lại nếu là 409). */
  onError?: (error: unknown, patch: P, retry: () => void) => void;
  /** Callback tuỳ chọn khi lưu thành công. */
  onSaved?: (patch: P, result: T) => void;
}

/** Một thay đổi đang chờ server trả lời, kèm `id` tăng dần để bỏ đúng nó khi xong hoặc lỗi. */
export interface PendingPatch<P> {
  id: number;
  patch: P;
}

/** Kiểm tra xem lỗi có phải là 409 Conflict hay không. */
export function isConflictError(error: unknown): boolean {
  if (error instanceof ApiError) {
    return error.status === 409 || error.code === "conflict";
  }
  if (typeof error === "object" && error !== null) {
    const e = error as { status?: unknown; code?: unknown };
    return e.status === 409 || e.code === "conflict";
  }
  return false;
}

/**
 * Tính giá trị hiển thị = bản server + các patch đang chờ theo thứ tự.
 */
export function computeOptimisticValue<T, P>(
  serverValue: T,
  pending: readonly PendingPatch<P>[],
  apply: (base: T, patch: P) => T,
): T {
  if (serverValue == null) return serverValue;
  let current: T = serverValue;
  for (const item of pending) {
    current = apply(current, item.patch);
  }
  return current;
}

/**
 * Lớp điều khiển hàng đợi lưu optimistic (logic thuần, có thể test độc lập với React).
 */
export class OptimisticQueue<T, P> {
  private serverValue: T;
  private pending: PendingPatch<P>[] = [];
  private nextId = 1;
  private queue: Promise<void> = Promise.resolve();
  private listeners = new Set<() => void>();
  private options: OptimisticResourceOptions<T, P>;
  private cachedDisplayValue: T;
  private isCacheDirty = true;

  constructor(options: OptimisticResourceOptions<T, P>) {
    this.options = options;
    this.serverValue = options.value;
    this.cachedDisplayValue = this.computeDisplayValue();
    this.isCacheDirty = false;
  }

  private computeDisplayValue(): T {
    return computeOptimisticValue(this.serverValue, this.pending, this.options.apply);
  }

  /** Đặt lại giá trị server từ bên ngoài (ví dụ sau khi tải lần đầu). */
  reset(val: T): void {
    this.serverValue = val;
    this.notify();
  }

  /** Thay bộ tuỳ chọn (hàm `save`, `apply`, callback) bằng bản của lần render mới nhất; không đổi giá trị hay hàng đợi. */
  updateOptions(options: OptimisticResourceOptions<T, P>): void {
    this.options = options;
  }

  /** Các thay đổi còn đang chờ server, theo thứ tự gửi (dùng cho test). */
  getPending(): readonly PendingPatch<P>[] {
    return this.pending;
  }

  /** Bản server gần nhất, chưa áp thay đổi đang chờ. */
  getServerValue(): T {
    return this.serverValue;
  }

  /** Giá trị hiển thị = bản server + các thay đổi đang chờ; tính lại khi có thay đổi, còn lại trả bản đã nhớ (cùng tham chiếu, để `useSyncExternalStore` không render thừa). */
  getValue(): T {
    if (this.isCacheDirty) {
      this.cachedDisplayValue = this.computeDisplayValue();
      this.isCacheDirty = false;
    }
    return this.cachedDisplayValue;
  }

  /** Đăng ký nghe mỗi khi giá trị hiển thị đổi; trả hàm huỷ đăng ký (đúng chữ ký `useSyncExternalStore` cần). */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    this.isCacheDirty = true;
    for (const listener of this.listeners) {
      listener();
    }
  }

  /**
   * Áp `patch` lên giá trị hiển thị ngay, rồi xếp vào hàng đợi để `save` lần lượt.
   * Xong thì bản server mới thay bản cũ; 409 thì `reload` và thử lại một lần; lỗi thì bỏ đúng patch này và gọi `onError` kèm `retry`.
   */
  update(patch: P): void {
    const item: PendingPatch<P> = { id: this.nextId++, patch };
    this.pending.push(item);
    this.notify();

    this.queue = this.queue.then(async () => {
      try {
        const result = await this.options.save(item.patch);
        this.serverValue = result;
        this.options.onSaved?.(item.patch, result);
      } catch (err) {
        if (isConflictError(err) && this.options.reload) {
          try {
            const fresh = await this.options.reload();
            this.serverValue = fresh;
            this.notify();

            const retryResult = await this.options.save(item.patch);
            this.serverValue = retryResult;
            this.options.onSaved?.(item.patch, retryResult);
          } catch (retryErr) {
            this.options.onError?.(retryErr, item.patch, () => this.update(item.patch));
          }
        } else {
          this.options.onError?.(err, item.patch, () => this.update(item.patch));
        }
      } finally {
        this.pending = this.pending.filter((p) => p.id !== item.id);
        this.notify();
      }
    });
  }

  /** Chờ toàn bộ các thao tác trong hàng đợi hoàn tất (cho test). */
  async flush(): Promise<void> {
    await this.queue;
  }
}

/**
 * Hook quản lý trạng thái optimistic cho tài nguyên (spec/10-ui.md §6.3):
 * - Trả `value`: bản server + các patch đang chờ, áp theo thứ tự.
 * - Trả `update(patch)`: áp patch ngay và đưa vào hàng đợi lưu tuần tự.
 * - Trả `reset(value)`: đặt lại bản server (ví dụ sau khi tải lần đầu).
 */
export function useOptimisticResource<T, P>(options: OptimisticResourceOptions<T, P>) {
  const queueRef = useRef<OptimisticQueue<T, P> | null>(null);
  if (!queueRef.current) {
    queueRef.current = new OptimisticQueue(options);
  }
  const queue = queueRef.current;

  useEffect(() => {
    queue.updateOptions(options);
  }, [options, queue]);

  const value = useSyncExternalStore(
    useCallback((onStoreChange) => queue.subscribe(onStoreChange), [queue]),
    useCallback(() => queue.getValue(), [queue]),
    useCallback(() => options.value, [options.value]),
  );

  const update = useCallback((patch: P) => queue.update(patch), [queue]);
  const reset = useCallback((val: T) => queue.reset(val), [queue]);

  return { value, update, reset, queue };
}
