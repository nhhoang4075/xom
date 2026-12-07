import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { z } from "zod";
import { createStoredState, type StoredStateArea } from "#src/lib/stored-state.ts";

export function useStoredState<T>(
  key: string,
  schema: z.ZodType<T>,
  fallback: T,
  area: StoredStateArea = "local",
): [T, (value: T) => void] {
  const store = useMemo(
    () => createStoredState({ key, schema, fallback, area }),
    [key, schema, fallback, area],
  );
  const value = useSyncExternalStore(store.subscribe, store.get, () => store.fallback);
  const set = useCallback((next: T) => store.set(next), [store]);
  return [value, set];
}
