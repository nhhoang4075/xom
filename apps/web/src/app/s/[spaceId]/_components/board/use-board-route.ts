"use client";

import { useCallback, useEffect, useState } from "react";

const PARAM = "board";
const BOARD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function boardIdFrom(search: string): string | null {
  const value = new URLSearchParams(search).get(PARAM);
  return value && BOARD_ID.test(value) ? value : null;
}

export function useBoardRoute() {
  const [boardId, setBoardId] = useState<string | null>(null);

  useEffect(() => {
    const read = () => setBoardId(boardIdFrom(window.location.search));
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);

  const openBoard = useCallback((id: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set(PARAM, id);
    window.history.pushState(null, "", url);
    setBoardId(id);
  }, []);

  const closeBoard = useCallback(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete(PARAM);
    window.history.replaceState(null, "", url);
    setBoardId(null);
  }, []);

  return { boardId, openBoard, closeBoard };
}
