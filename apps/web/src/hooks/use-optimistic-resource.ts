import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { OptimisticQueue, type OptimisticResourceOptions } from "#src/lib/optimistic.ts";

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
