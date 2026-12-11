"use client";

import { useEffect, useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import { boardZoneId } from "#src/lib/collab/boards.ts";

export function useBoardZone(spaceId: string, boardId: string): string | null {
  const [zoneId, setZoneId] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    api.boards(spaceId).then(
      (page) => {
        if (current) setZoneId(boardZoneId(page.items, boardId));
      },
      () => {},
    );
    return () => {
      current = false;
    };
  }, [spaceId, boardId]);

  return zoneId;
}
