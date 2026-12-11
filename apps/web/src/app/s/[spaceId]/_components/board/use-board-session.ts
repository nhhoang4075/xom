"use client";

import { boardDocName } from "@xom/core/rules/collab-doc-name";
import { useEffect, useState, useSyncExternalStore } from "react";
import { type BoardSession, openBoard } from "#src/lib/collab/board-session.ts";
import { INITIAL_BOARD_STATUS } from "#src/lib/collab/board-status.ts";
import { peersOf, peopleOf } from "#src/lib/collab/peers.ts";

const subscribeNothing = () => () => {};
const initial = () => INITIAL_BOARD_STATUS;

export function useBoardSession(spaceId: string, boardPageId: string | null) {
  const [session, setSession] = useState<BoardSession | null>(null);
  const [people, setPeople] = useState<{ userId: string; name: string }[]>([]);

  useEffect(() => {
    if (!boardPageId) return;
    const opened = openBoard(boardDocName(spaceId, boardPageId));
    setSession(opened);
    const awareness = opened.provider.awareness;
    const read = () => {
      if (awareness) setPeople(peopleOf(peersOf(awareness.getStates(), awareness.clientID)));
    };
    awareness?.on("change", read);
    return () => {
      awareness?.off("change", read);
      setSession(null);
      opened.release();
    };
  }, [spaceId, boardPageId]);

  const status = useSyncExternalStore(
    session?.subscribe ?? subscribeNothing,
    session?.snapshot ?? initial,
    initial,
  );
  return { session, status, people };
}
