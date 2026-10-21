"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import {
  type ToastAction,
  type ToastInput,
  type ToastItem,
  type ToastKind,
  type ToastOptions,
  ToastStore,
} from "#src/providers/toast-store.ts";

export type { ToastAction, ToastInput, ToastItem, ToastKind, ToastOptions };

export interface ToastFn {
  (input: ToastInput): string;
  info: (message: string, options?: Omit<ToastOptions, "kind">) => string;
  success: (message: string, options?: Omit<ToastOptions, "kind">) => string;
  error: (message: string, options?: Omit<ToastOptions, "kind">) => string;
}

export interface ToastContextValue {
  toasts: ToastItem[];
  toast: ToastFn;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);
/** Bản chụp phía server: một hằng, vì `useSyncExternalStore` cần cùng tham chiếu mỗi lần gọi. */
const NO_TOASTS: ToastItem[] = [];

/** Hook sử dụng hệ thống thông báo nổi (toast); chỉ dùng được trong `<ToastProvider>`. */
export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return ctx;
}

/** Provider cung cấp hệ thống thông báo nổi và hiển thị danh sách toast xếp chồng theo thiết kế. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const storeRef = useRef<ToastStore | null>(null);
  if (!storeRef.current) {
    storeRef.current = new ToastStore();
  }
  const store = storeRef.current;

  const toasts = useSyncExternalStore(
    (onStoreChange) => store.subscribe(onStoreChange),
    () => store.getToasts(),
    () => NO_TOASTS,
  );

  const dismiss = useCallback((id: string) => store.dismiss(id), [store]);

  const toast = useMemo(() => {
    const fn = ((input: ToastInput) => store.add(input)) as ToastFn;
    fn.info = (message: string, options?: Omit<ToastOptions, "kind">) =>
      store.add({ ...options, kind: "info", message });
    fn.success = (message: string, options?: Omit<ToastOptions, "kind">) =>
      store.add({ ...options, kind: "success", message });
    fn.error = (message: string, options?: Omit<ToastOptions, "kind">) =>
      store.add({ ...options, kind: "error", message });
    return fn;
  }, [store]);

  const value = useMemo(() => ({ toasts, toast, dismiss }), [toasts, toast, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-container" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`toast-item toast-${t.kind}`}
            role={t.kind === "error" ? "alert" : "status"}
          >
            <span className="toast-message">{t.message}</span>
            {t.action ? (
              <button
                type="button"
                className="toast-action"
                onClick={async () => {
                  try {
                    await t.action?.onClick();
                  } finally {
                    dismiss(t.id);
                  }
                }}
              >
                {t.action.label}
              </button>
            ) : null}
            <button type="button" className="toast-close" aria-label="Đóng" onClick={() => dismiss(t.id)}>
              ✕
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
