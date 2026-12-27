"use client";

import type { ChatMessageV2Dto, DmThreadV2, UserSummary } from "@xom/protocol";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import type { DmThreadEntry, DmThreadStore } from "#src/lib/world/dm-thread-store.ts";

const PAGE_SIZE = 50;
const EMPTY_ENTRIES: readonly DmThreadEntry[] = [];

export type DmPage = {
  status: "loading" | "ready" | "failed";
  cursor: string | null;
  load?: () => void;
};

type PageOptions = { cursor?: string; limit: number };

function useDmPages<T>(
  enabled: boolean,
  fetchPage: ((options: PageOptions) => Promise<{ items: T[]; nextCursor: string | null }>) | null,
  accept: (items: T[], append: boolean) => void,
) {
  const [page, setPage] = useState<DmPage>({ status: "loading", cursor: null });

  useEffect(() => {
    if (!enabled || !fetchPage) return;
    let active = true;
    let busy = false;

    const load = async (cursor: string | null) => {
      if (!active || busy) return;
      busy = true;
      const retry = () => void load(cursor);
      setPage({ status: "loading", cursor, load: cursor ? retry : undefined });
      try {
        const result = await fetchPage({ limit: PAGE_SIZE, ...(cursor ? { cursor } : {}) });
        if (!active) return;
        accept(result.items, cursor !== null);
        const next = result.nextCursor;
        setPage({ status: "ready", cursor: next, load: next ? () => void load(next) : undefined });
      } catch {
        if (active) setPage({ status: "failed", cursor, load: retry });
      } finally {
        busy = false;
      }
    };

    void load(null);
    return () => {
      active = false;
    };
  }, [enabled, fetchPage, accept]);

  return page;
}

export function useDmThreads(visible: boolean) {
  const [threads, setThreads] = useState<DmThreadV2[]>([]);
  const accept = useCallback((items: DmThreadV2[], append: boolean) => {
    setThreads((current) => (append ? [...current, ...items] : items));
  }, []);
  const page = useDmPages(visible, api.listDmThreads, accept);
  return { threads, page };
}

export function useDmThreadHistory(store: DmThreadStore, user: UserSummary | null, visible: boolean) {
  const userId = user?.userId ?? null;
  const fetchPage = useMemo(
    () => (userId ? (options: PageOptions) => api.listDmMessages(userId, options) : null),
    [userId],
  );
  const accept = useCallback(
    (items: ChatMessageV2Dto[]) => {
      if (userId) store.mergeHistory(userId, items);
    },
    [store, userId],
  );
  const page = useDmPages(visible, fetchPage, accept);

  const getMessages = useCallback(
    () => (userId ? store.getMessages(userId) : EMPTY_ENTRIES),
    [store, userId],
  );
  const messages: readonly DmThreadEntry[] = useSyncExternalStore(store.subscribe, getMessages, getMessages);
  return { messages, page };
}

export function useDmUnread(store: DmThreadStore) {
  return useSyncExternalStore(store.subscribe, store.getUnread, store.getUnread);
}
