import type { ServerMessage } from "@xom/protocol/realtime";
import { useCallback, useEffect, useRef, useState } from "react";

export type Cheer = { id: number; name: string; text: string };

export const CHEER_MS = 2_800;
const CHEERS_SHOWN = 12;

export function useTableTennisCheers() {
  const [cheers, setCheers] = useState<Cheer[]>([]);
  const nextId = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  useEffect(
    () => () => {
      for (const timer of timers.current) clearTimeout(timer);
    },
    [],
  );

  const handle = useCallback((msg: ServerMessage): boolean => {
    if (msg.type !== "table_tennis:cheered") return false;
    const cheer = { id: nextId.current++, name: msg.name, text: msg.text };
    setCheers((current) => [...current.slice(1 - CHEERS_SHOWN), cheer]);
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      setCheers((current) => current.filter((item) => item.id !== cheer.id));
    }, CHEER_MS);
    timers.current.add(timer);
    return true;
  }, []);

  return { cheers, handle };
}
