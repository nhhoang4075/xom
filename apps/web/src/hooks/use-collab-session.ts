"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { type CollabSession, openCollabSession } from "#src/lib/collab/collab-session.ts";
import { INITIAL_COLLAB_STATUS } from "#src/lib/collab/collab-status.ts";
import { peersOf, peopleOf } from "#src/lib/collab/peers.ts";

const subscribeNothing = () => () => {};
const initial = () => INITIAL_COLLAB_STATUS;

export function useCollabSession(docName: string | null) {
  const [session, setSession] = useState<CollabSession | null>(null);
  const [people, setPeople] = useState<{ userId: string; name: string }[]>([]);

  useEffect(() => {
    if (!docName) return;
    const opened = openCollabSession(docName);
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
  }, [docName]);

  const status = useSyncExternalStore(
    session?.subscribe ?? subscribeNothing,
    session?.snapshot ?? initial,
    initial,
  );
  return { session, status, people };
}
