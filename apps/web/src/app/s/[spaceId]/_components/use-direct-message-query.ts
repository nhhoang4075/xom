"use client";

import { useEffect, useRef, useState } from "react";
import { readDirectMessageRoute } from "#src/lib/direct-message-route.ts";

export function useDirectMessageQuery(spaceId: string): { spaceId: string; userId: string | null } | null {
  const [route, setRoute] = useState<{ spaceId: string; userId: string | null } | null>(null);
  const readSpaceId = useRef<string | null>(null);

  useEffect(() => {
    if (readSpaceId.current === spaceId) return;
    readSpaceId.current = spaceId;
    const { userId, hadParameter, cleanHref } = readDirectMessageRoute(window.location.href);
    if (hadParameter) window.history.replaceState(window.history.state, "", cleanHref);
    setRoute({ spaceId, userId });
  }, [spaceId]);

  return route?.spaceId === spaceId ? route : null;
}
