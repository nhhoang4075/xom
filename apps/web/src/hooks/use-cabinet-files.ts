"use client";

import type { FileDto, FileQuota } from "@xom/protocol";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";

export function useCabinetFiles(spaceId: string, { q, visible }: { q?: string; visible: boolean }) {
  const [files, setFiles] = useState<FileDto[]>([]);
  const [quota, setQuota] = useState<FileQuota | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [quotaLoading, setQuotaLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quotaError, setQuotaError] = useState<string | null>(null);
  const requestVersion = useRef(0);
  const currentQuery = q?.trim() || undefined;
  const previousQuery = useRef(currentQuery);

  const refresh = useCallback(async () => {
    if (!visible) return;
    const version = ++requestVersion.current;
    setLoading(true);
    setQuotaLoading(true);
    setError(null);
    setQuotaError(null);
    const [listResult, quotaResult] = await Promise.allSettled([
      api.listSpaceFiles(spaceId, currentQuery ? { q: currentQuery } : {}),
      api.fileQuota(spaceId),
    ]);
    if (version !== requestVersion.current) return;
    if (listResult.status === "fulfilled") {
      setFiles(listResult.value.items);
      setCursor(listResult.value.nextCursor);
    } else {
      setError("Không tải được tài liệu. Hãy thử lại.");
    }
    if (quotaResult.status === "fulfilled") {
      setQuota(quotaResult.value);
    } else {
      setQuotaError("Không tải được dung lượng.");
    }
    setLoading(false);
    setQuotaLoading(false);
  }, [currentQuery, spaceId, visible]);

  useEffect(() => {
    if (previousQuery.current !== currentQuery) {
      previousQuery.current = currentQuery;
      setFiles([]);
      setCursor(null);
    }
    if (!visible) return;
    void refresh();
    return () => {
      requestVersion.current += 1;
    };
  }, [currentQuery, refresh, visible]);

  const loadMore = useCallback(async () => {
    if (!visible || !cursor || loading) return;
    const version = requestVersion.current;
    setLoading(true);
    setError(null);
    try {
      const result = await api.listSpaceFiles(spaceId, {
        ...(currentQuery ? { q: currentQuery } : {}),
        cursor,
      });
      if (version !== requestVersion.current) return;
      setFiles((current) => [...current, ...result.items]);
      setCursor(result.nextCursor);
    } catch {
      if (version === requestVersion.current) setError("Không tải thêm được tài liệu. Hãy thử lại.");
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [currentQuery, cursor, loading, spaceId, visible]);

  return {
    files,
    loading,
    error,
    hasMore: cursor !== null,
    loadMore,
    refresh,
    quota,
    quotaLoading,
    quotaError,
  };
}
