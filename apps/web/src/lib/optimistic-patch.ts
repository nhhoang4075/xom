/**
 * Phần thuần của lưu optimistic (spec/10-ui.md §6.3), không dính React.
 * Thứ tự nối tiếp do `scope` của TanStack Query bảo đảm (luật 1, 2); ở đây chỉ có: gộp bản server với thay đổi đang chờ,
 * bỏ một thay đổi, và một lần lưu có xử lý 409 (luật 6).
 */
import type { MutationObserverOptions, QueryClient, QueryKey } from "@tanstack/react-query";
import type { ToastInput } from "#src/providers/toast-store.ts";

/** Một thay đổi đang chờ server, kèm `id` tăng dần để bỏ đúng nó khi xong hoặc lỗi. */
export interface PendingChange<P> {
  id: number;
  patch: P;
}

/** Biến của một lần lưu: chính là {@link PendingChange}. */
export type PatchVariables<P> = PendingChange<P>;

/** Lỗi 409 (sửa trên máy khác): `status === 409` hoặc `code === "conflict"`. */
export function isConflictError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const e = error as { status?: unknown; code?: unknown };
  return e.status === 409 || e.code === "conflict";
}

/** Giá trị hiển thị = bản server gần nhất + các thay đổi còn đang chờ, áp theo thứ tự (luật 1). `undefined` khi chưa có bản server. */
export function computeDisplayValue<T, P>(
  server: T | undefined,
  pending: readonly PendingChange<P>[],
  apply: (base: T, patch: P) => T,
): T | undefined {
  if (server === undefined) return undefined;
  let current: T = server;
  for (const change of pending) current = apply(current, change.patch);
  return current;
}

/** Thêm một thay đổi vào cuối danh sách đang chờ. */
export function addPending<P>(
  pending: readonly PendingChange<P>[],
  change: PendingChange<P>,
): PendingChange<P>[] {
  return [...pending, change];
}

/** Bỏ đúng một thay đổi (khi xong hoặc lỗi); các thay đổi khác giữ nguyên (luật 4). */
export function removePending<P>(pending: readonly PendingChange<P>[], id: number): PendingChange<P>[] {
  return pending.filter((change) => change.id !== id);
}

/** Toast lỗi không tự ẩn kèm nút "Thử lại" (luật 4). */
export function failureToast(retry: () => void): ToastInput {
  return {
    kind: "error",
    message: "Chưa lưu được. Đã trả lại như cũ.",
    action: { label: "Thử lại", onClick: retry },
  };
}

/** Cấu hình lưu một tài nguyên. `T` là bản server, `P` là một thay đổi (PATCH từng phần). */
export interface PatchSaveConfig<T, P> {
  /** Khoá cache của tài nguyên; cũng là nguồn của `scope` để các lần lưu chạy lần lượt. */
  queryKey: QueryKey;
  /** Gửi đúng phần vừa đổi. `server` là bản server mới nhất lúc gửi (lấy `revision` từ đây, không từ giá trị hiển thị). */
  save: (patch: P, server: T) => Promise<T>;
  /** Tải bản mới nhất từ server (dùng khi 409 hoặc chưa có bản nào). */
  reload: () => Promise<T>;
}

/** Id `scope` của một tài nguyên: các lần lưu cùng id chạy nối tiếp. */
export function scopeIdFor(queryKey: QueryKey): string {
  return JSON.stringify(queryKey);
}

/**
 * Một lần lưu: lấy bản server mới nhất từ cache (chưa có thì tải), gửi `patch`; 409 thì tải bản mới về cache
 * và gửi lại đúng một lần (luật 6); lỗi lần hai ném ra cho người gọi xử lý như luật 4. Thành công ghi response vào cache.
 */
export async function savePatch<T, P>(qc: QueryClient, config: PatchSaveConfig<T, P>, patch: P): Promise<T> {
  const { queryKey } = config;
  // Một refetch đang bay không được ghi đè bản server mới hơn sau khi lưu xong.
  await qc.cancelQueries({ queryKey });
  let server = qc.getQueryData<T>(queryKey);
  if (server === undefined) {
    server = await config.reload();
    qc.setQueryData(queryKey, server);
  }
  let result: T;
  try {
    result = await config.save(patch, server);
  } catch (error) {
    if (!isConflictError(error)) throw error;
    const fresh = await config.reload();
    qc.setQueryData(queryKey, fresh);
    result = await config.save(patch, fresh);
  }
  qc.setQueryData(queryKey, result);
  return result;
}

/** Hàm gọi lại của một lần lưu; `onSettled` luôn chạy sau `onSaved` hoặc `onFailed`. */
export interface PatchHooks<T, P> {
  onSaved?: (vars: PatchVariables<P>, result: T) => void;
  onFailed?: (vars: PatchVariables<P>, error: unknown) => void;
  onSettled?: (vars: PatchVariables<P>) => void;
}

/** Tuỳ chọn `useMutation` / `MutationObserver` cho một tài nguyên: `scope` chung nên các lần lưu chạy lần lượt (luật 2). */
export function patchMutationOptions<T, P>(
  qc: QueryClient,
  config: PatchSaveConfig<T, P>,
  hooks: PatchHooks<T, P>,
): MutationObserverOptions<T, unknown, PatchVariables<P>> {
  return {
    scope: { id: scopeIdFor(config.queryKey) },
    retry: false,
    mutationFn: (vars) => savePatch(qc, config, vars.patch),
    onSuccess: (result, vars) => hooks.onSaved?.(vars, result),
    onError: (error, vars) => hooks.onFailed?.(vars, error),
    onSettled: (_result, _error, vars) => hooks.onSettled?.(vars),
  };
}
