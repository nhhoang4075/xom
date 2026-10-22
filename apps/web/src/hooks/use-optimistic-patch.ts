import { type QueryKey, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import {
  addPending,
  computeDisplayValue,
  failureToast,
  type PatchVariables,
  type PendingChange,
  patchMutationOptions,
  removePending,
} from "#src/lib/optimistic-patch.ts";
import { useToast } from "#src/providers/toast.tsx";

/** Tuỳ chọn của {@link useOptimisticPatch}. `T` là tài nguyên (bản server), `P` là một thay đổi. */
export interface OptimisticPatchOptions<T, P> {
  /** Khoá cache của tài nguyên, cũng là nguồn của `scope` để các lần lưu chạy lần lượt. */
  queryKey: QueryKey;
  /** Tải bản server (lần đầu, và khi 409). */
  load: () => Promise<T>;
  /** Áp một thay đổi lên giá trị hiển thị. */
  apply: (base: T, patch: P) => T;
  /** Gửi đúng phần vừa đổi; `server` là bản server mới nhất lúc gửi (lấy `revision` từ đây). */
  save: (patch: P, server: T) => Promise<T>;
  /** Có thì hiện toast thành công với chữ này (cài đặt: "Đã lưu"); không có thì không toast (cảm xúc, theo dõi). */
  successMessage?: string;
  /** Chuyển lỗi lưu thành nội dung toast riêng; trả `undefined` để dùng lời nhắc chung. */
  errorMessage?: (error: unknown, patch: P) => string | undefined;
}

/**
 * Lưu optimistic theo spec/10-ui.md §6.3, xây trên `useQuery` + `useMutation` có `scope`:
 * `value` = bản server + các thay đổi còn đang chờ; `update(patch)` áp ngay và gửi PATCH từng phần, nối tiếp;
 * lỗi thì bỏ đúng thay đổi đó và hiện toast lỗi có "Thử lại"; 409 thì tải bản mới rồi gửi lại một lần.
 */
export function useOptimisticPatch<T, P>(options: OptimisticPatchOptions<T, P>) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const query = useQuery({ queryKey: options.queryKey, queryFn: options.load });
  const [pending, setPending] = useState<PendingChange<P>[]>([]);
  const nextId = useRef(1);

  // Callback chạy muộn (sau khi request xong) phải dùng options và toast mới nhất, không phải closure của lần render cũ.
  const latest = useRef({ options, toast });
  latest.current = { options, toast };

  const updateRef = useRef<(patch: P) => void>(() => {});

  const mutation = useMutation<T, unknown, PatchVariables<P>>(
    patchMutationOptions<T, P>(
      qc,
      {
        queryKey: options.queryKey,
        save: (patch, server) => latest.current.options.save(patch, server),
        reload: () => latest.current.options.load(),
      },
      {
        onSaved: () => {
          const message = latest.current.options.successMessage;
          if (message) latest.current.toast.success(message);
        },
        onFailed: (vars, error) => {
          const message = latest.current.options.errorMessage?.(error, vars.patch);
          latest.current.toast(failureToast(() => updateRef.current(vars.patch), message));
        },
        onSettled: (vars) => setPending((list) => removePending(list, vars.id)),
      },
    ),
  );
  const mutate = mutation.mutate;

  const update = useCallback(
    (patch: P) => {
      const change = { id: nextId.current++, patch };
      setPending((list) => addPending(list, change));
      mutate(change);
    },
    [mutate],
  );
  updateRef.current = update;

  const value = computeDisplayValue(query.data, pending, options.apply);
  return { value, update, isLoading: query.isPending, error: query.error };
}
