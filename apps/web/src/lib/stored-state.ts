import type { z } from "zod";

export type StoredStateArea = "local" | "session";

export interface StoredStateOptions<T> {
  key: string;
  schema: z.ZodType<T>;
  fallback: T;
  area?: StoredStateArea;
}

export interface StoredState<T> {
  get(): T;
  set(value: T): void;
  subscribe(listener: () => void): () => void;
  fallback: T;
}

const channels = new Map<string, Set<() => void>>();

function storageOf(area: StoredStateArea): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return area === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

function readText(area: StoredStateArea, key: string): string | null {
  try {
    return storageOf(area)?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function createStoredState<T>(options: StoredStateOptions<T>): StoredState<T> {
  const { key, schema, fallback, area = "local" } = options;
  const channelKey = `${area}:${key}`;
  let raw: string | null | undefined;
  let cached: T = fallback;
  let memoryOnly: { value: T } | null = null;

  const listenersOf = () => {
    let set = channels.get(channelKey);
    if (!set) {
      set = new Set();
      channels.set(channelKey, set);
    }
    return set;
  };

  const read = (): T => {
    if (memoryOnly) return memoryOnly.value;
    const text = readText(area, key);
    if (text === raw) return cached;
    raw = text;
    if (text === null) {
      cached = fallback;
      return cached;
    }
    try {
      const parsed = schema.safeParse(JSON.parse(text));
      cached = parsed.success ? parsed.data : fallback;
    } catch {
      cached = fallback;
    }
    return cached;
  };

  return {
    fallback,
    get: read,
    set(value) {
      try {
        const storage = storageOf(area);
        if (!storage) throw new Error("no storage");
        storage.setItem(key, JSON.stringify(value));
        memoryOnly = null;
      } catch {
        memoryOnly = { value };
      }
      for (const listener of listenersOf()) listener();
    },
    subscribe(listener) {
      const listeners = listenersOf();
      listeners.add(listener);
      const onStorage = (event: StorageEvent) => {
        if (area === "local" && event.key === key) listener();
      };
      if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(listener);
        if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
      };
    },
  };
}
