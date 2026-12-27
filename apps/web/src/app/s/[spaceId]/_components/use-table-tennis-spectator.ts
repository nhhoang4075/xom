import { type ClientMessage, type ServerMessage, TABLE_TENNIS_MAX_SPECTATORS } from "@xom/protocol/realtime";
import { useCallback, useRef, useState } from "react";
import { TableTennisMotion } from "#src/lib/world/table-tennis-track.ts";
import type { ToastFn } from "#src/providers/toast.tsx";
import type { TableTennisSpectatorMatch } from "./table-tennis-spectator-dialog.tsx";

export function watchRejectedText(code: string): string {
  switch (code) {
    case "not_found":
      return "Bàn này không có trận nào đang diễn ra";
    case "conflict":
      return `Bàn đã đủ ${TABLE_TENNIS_MAX_SPECTATORS} người xem`;
    case "forbidden":
      return "Bạn không xem được trận này";
    default:
      return "Chưa xem được trận. Hãy thử lại.";
  }
}

export function useTableTennisSpectator({
  send,
  toast,
  onClosed,
}: {
  send: (message: ClientMessage) => boolean;
  toast: { current: ToastFn };
  onClosed: () => void;
}) {
  const [view, setView] = useState<TableTennisSpectatorMatch | null>(null);
  const [motion] = useState(() => new TableTennisMotion());
  const watching = useRef<string | null>(null);
  const last = useRef<TableTennisSpectatorMatch | null>(null);

  const clear = useCallback(() => {
    const open = last.current !== null;
    watching.current = null;
    last.current = null;
    motion.clear();
    setView(null);
    if (open) onClosed();
  }, [motion, onClosed]);

  const watch = useCallback(
    (tableKey: string) => {
      watching.current = tableKey;
      if (!send({ type: "table_tennis:watch", tableKey })) {
        watching.current = null;
        toast.current.error("Mất kết nối. Hãy thử lại sau khi kết nối.");
      }
    },
    [send, toast],
  );

  const stop = useCallback(() => {
    const tableKey = watching.current;
    if (tableKey) send({ type: "table_tennis:unwatch", tableKey });
    clear();
  }, [send, clear]);

  const resume = useCallback(() => {
    const tableKey = watching.current;
    if (tableKey) send({ type: "table_tennis:watch", tableKey });
  }, [send]);

  const handle = useCallback(
    (msg: ServerMessage): boolean => {
      if (msg.type === "table_tennis:spectator_state") {
        if (msg.match.tableKey !== watching.current) return true;
        last.current = msg.match;
        motion.record(msg.match, performance.now());
        setView(msg.match);
        return true;
      }
      if (msg.type === "table_tennis:watch_ended") {
        if (msg.tableKey !== watching.current) return true;
        const final = last.current;
        clear();
        toast.current.info(
          final?.phase === "result" && final.winner
            ? `Trận đã kết thúc, ${final[final.winner].name} thắng`
            : "Đã dừng xem trận bóng bàn",
        );
        return true;
      }
      if (msg.type === "message:rejected" && msg.refType === "table_tennis:watch") {
        if (!watching.current) return true;
        clear();
        toast.current.info(watchRejectedText(msg.code));
        return true;
      }
      return false;
    },
    [clear, motion, toast],
  );

  return { view, motion, watching, watch, stop, resume, handle };
}
