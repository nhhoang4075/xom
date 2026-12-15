"use client";

import type { DmThreadV2, UserSummary } from "@xom/protocol";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import type { DmThreadEntry, DmThreadStore } from "#src/lib/world/dm-thread-store.ts";

const PAGE_SIZE = 50;
const EMPTY_ENTRIES: readonly DmThreadEntry[] = [];

export function useDmThreads(visible: boolean) {
  const [threads, setThreads] = useState<DmThreadV2[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    setLoading(true);
    setError(null);
    api
      .listDmThreads({ limit: PAGE_SIZE })
      .then((result) => {
        if (!active) return;
        setThreads(result.items);
        setCursor(result.nextCursor);
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : "Không tải được danh sách tin nhắn.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [visible]);

  const loadMore = useCallback(async () => {
    if (!cursor || loading) return;
    setLoading(true);
    setError(null);
    try {
      const result = await api.listDmThreads({ cursor, limit: PAGE_SIZE });
      setThreads((current) => [...current, ...result.items]);
      setCursor(result.nextCursor);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Không tải thêm được hội thoại.");
    } finally {
      setLoading(false);
    }
  }, [cursor, loading]);

  return { threads, cursor, loading, error, loadMore };
}

export function useDmThreadHistory(store: DmThreadStore, user: UserSummary | null, visible: boolean) {
  const userId = user?.userId ?? null;
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setCursor(null);
    if (!visible || !userId) return;
    let active = true;
    setLoading(true);
    setError(null);
    api
      .listDmMessages(userId, { limit: PAGE_SIZE })
      .then((result) => {
        if (!active) return;
        store.mergeHistory(userId, result.items);
        setCursor(result.nextCursor);
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : "Không tải được hội thoại.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [store, userId, visible]);

  const loadOlder = useCallback(async () => {
    if (!userId || !cursor || loading) return;
    setLoading(true);
    setError(null);
    try {
      const result = await api.listDmMessages(userId, { cursor, limit: PAGE_SIZE });
      store.mergeHistory(userId, result.items);
      setCursor(result.nextCursor);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Không tải thêm được tin nhắn.");
    } finally {
      setLoading(false);
    }
  }, [cursor, loading, store, userId]);

  const getMessages = useCallback(
    () => (userId ? store.getMessages(userId) : EMPTY_ENTRIES),
    [store, userId],
  );
  const messages: readonly DmThreadEntry[] = useSyncExternalStore(store.subscribe, getMessages, getMessages);
  return { messages, cursor, loading, error, loadOlder };
}

export function useDmUnread(store: DmThreadStore) {
  return useSyncExternalStore(store.subscribe, store.getUnread, store.getUnread);
}
