import { useSyncExternalStore } from "react";

const AVAILABLE = process.env.NODE_ENV !== "production";
const URL_FLAG = { name: "debug", value: "collision" } as const;

const listeners = new Set<() => void>();
let enabled = false;
let read = false;

function snapshot(): boolean {
  if (!read && typeof window !== "undefined") {
    read = true;
    enabled = AVAILABLE && new URLSearchParams(window.location.search).get(URL_FLAG.name) === URL_FLAG.value;
  }
  return enabled;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function toggle(): void {
  if (!AVAILABLE) return;
  enabled = !snapshot();
  for (const listener of listeners) listener();
}

export function useCollisionDebug(): { available: boolean; enabled: boolean; toggle: () => void } {
  const on = useSyncExternalStore(subscribe, snapshot, () => false);
  return { available: AVAILABLE, enabled: on, toggle };
}
