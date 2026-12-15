import type { ClientPresenceState } from "#src/lib/world/idle-presence.ts";

export const IDLE_ACTIVITY_EVENTS = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"] as const;

export function bindBfcacheLifecycle(
  target: EventTarget,
  client: { start(): void; stop(options?: { leave?: boolean }): void },
  keepSessionOnHide: () => boolean = () => false,
): () => void {
  const leave = () => client.stop({ leave: !keepSessionOnHide() });
  const resume = (event: Event) => {
    if ((event as PageTransitionEvent).persisted) client.start();
  };
  target.addEventListener("pagehide", leave);
  target.addEventListener("pageshow", resume);
  return () => {
    target.removeEventListener("pagehide", leave);
    target.removeEventListener("pageshow", resume);
  };
}

export function bindIdleActivity(target: EventTarget, onActivity: () => void): () => void {
  for (const type of IDLE_ACTIVITY_EVENTS) target.addEventListener(type, onActivity, { passive: true });
  return () => {
    for (const type of IDLE_ACTIVITY_EVENTS) target.removeEventListener(type, onActivity);
  };
}

export function presenceToResend(
  desired: ClientPresenceState | undefined,
  current: string | undefined,
): ClientPresenceState | null {
  if (!desired || desired === current) return null;
  return desired;
}
