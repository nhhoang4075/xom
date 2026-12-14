"use client";

import type { ServerMessage } from "@xom/protocol/realtime";
import { Dialog } from "@xom/ui";
import { Pause, Play, Trophy, WifiOff } from "lucide-react";
import type { CourtStatus } from "./table-tennis-court.tsx";
import { TableTennisCourt } from "./table-tennis-court.tsx";
import styles from "./table-tennis-dialog.module.css";
import { TableTennisScoreboard } from "./table-tennis-scoreboard.tsx";

export type TableTennisSpectatorMatch = Extract<
  ServerMessage,
  { type: "table_tennis:spectator_state" }
>["match"];

export function spectatorStatus(match: TableTennisSpectatorMatch, connected: boolean): CourtStatus {
  if (!connected) return { text: "Đang kết nối lại…", tone: "warn", icon: WifiOff };
  switch (match.phase) {
    case "serve":
      return { text: `${match[match.serving].name} giao`, tone: "neutral", icon: Play };
    case "playing":
      return { text: "", tone: "neutral" };
    case "paused":
      return { text: "Tạm dừng", tone: "warn", icon: Pause };
    case "result":
      return match.winner
        ? { text: `${match[match.winner].name} thắng`, tone: "win", icon: Trophy }
        : { text: "Hết trận", tone: "neutral" };
  }
}

export function TableTennisSpectatorDialog({
  match,
  connected,
  onClose,
}: {
  match: TableTennisSpectatorMatch;
  connected: boolean;
  onClose: () => void;
}) {
  const live = connected && (match.phase === "serve" || match.phase === "playing");
  return (
    <Dialog
      title="Xem bóng bàn"
      open
      closeLabel="Đóng"
      closeButtonSize="lg"
      scrim="plain"
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <div className={styles.game} data-result={match.phase === "result" || undefined} data-spectating="">
        <TableTennisScoreboard
          near={{
            name: match.south.name,
            score: match.south.score,
            serving: live && match.serving === "south",
          }}
          far={{
            name: match.north.name,
            score: match.north.score,
            serving: live && match.serving === "north",
          }}
        />
        <div className={styles.tray}>
          <div className={styles.playArea}>
            <div className={styles.surface}>
              <TableTennisCourt
                near={{ x: match.south.x, swingSeq: match.south.swingSeq, name: match.south.name }}
                far={{ x: match.north.x, swingSeq: match.north.swingSeq, name: match.north.name }}
                flip={false}
                ball={live ? match.ball : null}
                lastShot={match.lastShot}
                lastBounce={match.lastBounce}
                rally={match.rally}
                status={spectatorStatus(match, connected)}
              />
            </div>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
