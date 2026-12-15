"use client";

import { type ReactNode, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { mediaKeyAction } from "#src/lib/media/media-keys.ts";
import { IDLE_MEDIA_SNAPSHOT, type MediaSession } from "#src/lib/media/session.ts";
import { bindIdleActivity } from "#src/lib/world/page-lifecycle.ts";
import { MediaContext, type MediaContextValue } from "#src/providers/media-context.ts";

const TICK_MS = 250;

export function MediaProvider({
  session,
  canUseKeys,
  children,
}: {
  session: MediaSession;
  canUseKeys: () => boolean;
  children: ReactNode;
}) {
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot, () => IDLE_MEDIA_SNAPSHOT);

  const canUseKeysRef = useRef(canUseKeys);
  canUseKeysRef.current = canUseKeys;

  useEffect(() => {
    session.start();
    const timer = setInterval(() => session.tick(), TICK_MS);
    const onKey = (event: KeyboardEvent) => {
      const action = mediaKeyAction(event);
      if (!action || !canUseKeysRef.current()) return;
      event.preventDefault();
      if (action === "mic") void session.toggleMic();
      else void session.toggleCamera();
    };
    window.addEventListener("keydown", onKey);
    const unbindActivity = bindIdleActivity(window, () => session.recordActivity());
    const onVisibility = () => {
      if (document.visibilityState === "visible") session.recordActivity();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(timer);
      window.removeEventListener("keydown", onKey);
      unbindActivity();
      document.removeEventListener("visibilitychange", onVisibility);
      session.stop();
    };
  }, [session]);

  const value = useMemo<MediaContextValue>(
    () => ({
      ...snapshot,
      toggleMic: () => void session.toggleMic(),
      toggleCamera: () => void session.toggleCamera(),
      retry: () => void session.retry(),
      startScreenShare: (mode) => void session.startScreenShare(mode),
      stopScreenShare: () => void session.stopScreenShare(),
      attachScreenShare: (userId, target) => session.attachScreenShare(userId, target),
      setVisibleVideoUsers: (userIds) => session.setVisibleVideoUsers(userIds),
      clearError: (kind) => session.clearError(kind),
    }),
    [snapshot, session],
  );

  return <MediaContext.Provider value={value}>{children}</MediaContext.Provider>;
}
