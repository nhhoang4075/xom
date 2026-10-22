export type ToastKind = "info" | "success" | "error";

export interface ToastAction {
  label: string;
  onClick: () => void | Promise<void>;
}

/** Chạy hành động của toast rồi luôn đóng toast sau khi hành động kết thúc. */
export async function runToastAction(action: ToastAction, dismiss: () => void): Promise<void> {
  try {
    await action.onClick();
  } finally {
    dismiss();
  }
}

export interface ToastOptions {
  kind?: ToastKind;
  action?: ToastAction;
  timeout?: number;
}

export interface ToastItem {
  id: string;
  kind: ToastKind;
  message: string;
  action?: ToastAction | undefined;
  timeout?: number | undefined;
}

export type ToastInput =
  | string
  | {
      id?: string;
      kind?: ToastKind;
      message: string;
      action?: ToastAction;
      timeout?: number;
    };

const MAX_TOASTS = 3;
const DEFAULT_TIMEOUT_MS = 5000;

let nextId = 1;

/**
 * Quản lý hàng đợi toast thuần tuý (không phụ thuộc React).
 * Tuân thủ spec/10-ui.md §6.1:
 * - Tối đa 3 toast chồng nhau, ưu tiên giữ toast lỗi khi đầy.
 * - Info và success tự ẩn sau 5 giây; error không tự ẩn.
 * - Gộp các toast trùng nội dung liên tiếp và đặt lại bộ đếm 5 giây.
 * - Tự động dọn timer khi dismiss hoặc clear.
 */
export class ToastStore {
  private items: ToastItem[] = [];
  /** Bản chụp cho `useSyncExternalStore`: chỉ đổi khi danh sách đổi, nên đọc nhiều lần trả cùng một mảng. */
  private snapshot: ToastItem[] = [];
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private listeners = new Set<() => void>();

  /** Danh sách toast hiện tại; trả cùng một mảng cho tới lần đổi kế tiếp (React so bằng tham chiếu). */
  getToasts(): ToastItem[] {
    return this.snapshot;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    this.snapshot = [...this.items];
    for (const listener of this.listeners) {
      listener();
    }
  }

  private clearTimer(id: string) {
    const timer = this.timers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(id);
    }
  }

  private scheduleDismiss(id: string, timeoutMs: number) {
    this.clearTimer(id);
    if (timeoutMs > 0) {
      const timer = setTimeout(() => {
        this.dismiss(id);
      }, timeoutMs);
      this.timers.set(id, timer);
    }
  }

  add(input: ToastInput): string {
    const raw = typeof input === "string" ? { message: input } : input;
    const kind = raw.kind ?? "info";
    const message = raw.message;
    const action = raw.action;
    const defaultTimeout = kind === "error" ? 0 : DEFAULT_TIMEOUT_MS;
    const timeout = raw.timeout !== undefined ? raw.timeout : defaultTimeout;

    // Gộp toast trùng nội dung và cùng loại (ví dụ bấm liên tục "Đã lưu")
    const existingIndex = this.items.findIndex((item) => item.message === message && item.kind === kind);

    if (existingIndex >= 0) {
      const existing = this.items[existingIndex];
      if (existing) {
        if (timeout > 0) {
          this.scheduleDismiss(existing.id, timeout);
        } else {
          this.clearTimer(existing.id);
        }
        const updated = { ...existing, ...(action ? { action } : {}), timeout };
        if (updated.action !== existing.action || updated.timeout !== existing.timeout) {
          this.items[existingIndex] = updated;
          this.notify();
        }
        return existing.id;
      }
    }

    const id = raw.id ?? `toast-${nextId++}-${Date.now()}`;
    const newItem: ToastItem = { id, kind, message, action, timeout };

    // Giới hạn tối đa 3 toast chồng nhau
    if (this.items.length >= MAX_TOASTS) {
      // Ưu tiên giữ lại các toast lỗi, đẩy toast không phải lỗi cũ nhất ra
      const nonErrorIndex = this.items.findIndex((item) => item.kind !== "error");
      const dropIndex = nonErrorIndex >= 0 ? nonErrorIndex : 0;
      const dropped = this.items[dropIndex];
      if (dropped) {
        this.clearTimer(dropped.id);
        this.items.splice(dropIndex, 1);
      }
    }

    this.items.push(newItem);

    if (timeout > 0) {
      this.scheduleDismiss(id, timeout);
    }

    this.notify();
    return id;
  }

  dismiss(id: string): void {
    this.clearTimer(id);
    const index = this.items.findIndex((item) => item.id === id);
    if (index >= 0) {
      this.items.splice(index, 1);
      this.notify();
    }
  }

  clear(): void {
    for (const id of this.timers.keys()) {
      this.clearTimer(id);
    }
    this.items = [];
    this.notify();
  }
}
