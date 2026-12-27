"use client";

import type { CollabDoc } from "@xom/protocol";
import { useCallback, useEffect, useState } from "react";

type CollabKind = CollabDoc["kind"];

export interface OpenCollabItem {
  kind: CollabKind;
  spaceItemId: string;
}

const KINDS: readonly CollabKind[] = ["board", "note"];
const ITEM_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function collabItemFrom(search: string): OpenCollabItem | null {
  const params = new URLSearchParams(search);
  for (const kind of KINDS) {
    const spaceItemId = params.get(kind);
    if (spaceItemId && ITEM_ID.test(spaceItemId)) return { kind, spaceItemId };
  }
  return null;
}

function urlWithoutItem(): URL {
  const url = new URL(window.location.href);
  for (const kind of KINDS) url.searchParams.delete(kind);
  return url;
}

export function useCollabRoute() {
  const [item, setItem] = useState<OpenCollabItem | null>(null);

  useEffect(() => {
    const read = () => setItem(collabItemFrom(window.location.search));
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);

  const openCollabItem = useCallback((kind: CollabKind, spaceItemId: string) => {
    const url = urlWithoutItem();
    url.searchParams.set(kind, spaceItemId);
    window.history.pushState(null, "", url);
    setItem({ kind, spaceItemId });
  }, []);

  const closeCollabItem = useCallback(() => {
    window.history.replaceState(null, "", urlWithoutItem());
    setItem(null);
  }, []);

  return {
    boardId: item?.kind === "board" ? item.spaceItemId : null,
    noteId: item?.kind === "note" ? item.spaceItemId : null,
    openCollabItem,
    closeCollabItem,
  };
}
