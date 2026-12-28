"use client";

import { TABLE_TENNIS_SWING_COOLDOWN_MS } from "@xom/core/sim";
import { TABLE_TENNIS_WIDTH, type TableTennisMatch, type TableTennisSeat } from "@xom/protocol/realtime";
import { Button, Dialog, Icon } from "@xom/ui";
import { CircleHelp, Hourglass, LogOut, Pause, Play, RotateCcw, Trophy, WifiOff } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTableTennisControls } from "#src/hooks/use-table-tennis-controls.ts";
import type { TableTennisMotion } from "#src/lib/world/table-tennis-track.ts";
import { TableTennisCheerTicker } from "./table-tennis-cheers.tsx";
import type { CourtStatus } from "./table-tennis-court.tsx";
import styles from "./table-tennis-dialog.module.css";
import { TableTennisPad } from "./table-tennis-pad.tsx";
import { TableTennisScoreboard } from "./table-tennis-scoreboard.tsx";
import type { Cheer } from "./use-table-tennis-cheers.ts";

const AIM_INTERVAL_MS = 50;

function matchStatus(match: TableTennisMatch, seat: TableTennisSeat, connected: boolean): CourtStatus {
  if (!connected) return { text: "Đang kết nối lại…", tone: "warn", icon: WifiOff };
  switch (match.phase) {
    case "waiting":
      return { text: "Chờ đối thủ", tone: "neutral", icon: Hourglass };
    case "serve":
      return { text: match.serving === seat ? "Bạn giao" : "Đối thủ giao", tone: "neutral", icon: Play };
    case "playing":
      return { text: "", tone: "neutral" };
    case "paused":
      return { text: "Tạm dừng", tone: "warn", icon: Pause };
    case "result":
    case "ended":
      if (match.winner)
        return match.winner === seat
          ? { text: "Bạn thắng", tone: "win", icon: Trophy }
          : { text: "Đối thủ thắng", tone: "neutral" };
      return match.departed
        ? { text: "Đối thủ rời bàn", tone: "neutral", icon: LogOut }
        : { text: "Hết trận", tone: "neutral" };
  }
}

export function TableTennisDialog({
  match,
  motion,
  userId,
  connected,
  onAim,
  onSwing,
  onLeave,
  onRematch,
  onGuide,
  onStandings,
  cheers = [],
}: {
  onStandings?: () => void;
  match: TableTennisMatch;
  motion: TableTennisMotion;
  userId: string;
  connected: boolean;
  onAim: (matchId: string, x: number) => boolean;
  onSwing: (matchId: string, spin: number) => boolean;
  onLeave: () => void;
  onRematch: (matchId: string) => void;
  onGuide?: () => void;
  cheers?: readonly Cheer[];
}) {
  const seat = match.north?.userId === userId ? "north" : "south";
  const self = match[seat];
  const opponent = seat === "north" ? match.south : match.north;
  const active = connected && (match.phase === "serve" || match.phase === "playing");
  const serverX = self?.x ?? TABLE_TENNIS_WIDTH / 2;
  const serverSeq = self?.swingSeq ?? 0;
  const lastSent = useRef<number | null>(null);
  const lastSentAt = useRef(0);
  const lastLocalSwing = useRef(Number.NEGATIVE_INFINITY);
  const [predictedSeq, setPredictedSeq] = useState(0);
  const selfToServe = active && match.phase === "serve" && match.serving === seat;

  const sendAim = useRef<() => void>(() => {});
  const controls = useTableTennisControls({
    active,
    initialX: serverX,
    canTapServe: selfToServe,
    onMove: () => {
      if (active && Date.now() - lastSentAt.current >= AIM_INTERVAL_MS) sendAim.current();
    },
    onSwing: (spin) => {
      if (!onSwing(match.matchId, spin)) return;
      const now = performance.now();
      if (now - lastLocalSwing.current < TABLE_TENNIS_SWING_COOLDOWN_MS) return;
      lastLocalSwing.current = now;
      setPredictedSeq((seq) => Math.max(seq, serverSeq) + 1);
    },
  });

  const flushAim = useCallback(() => {
    if (!active) return;
    const x = controls.target.current;
    if (lastSent.current === x) return;
    if (onAim(match.matchId, x)) {
      lastSent.current = x;
      lastSentAt.current = Date.now();
    }
  }, [active, controls.target, match.matchId, onAim]);
  sendAim.current = flushAim;

  useEffect(() => {
    if (!active) return;
    lastSent.current = null;
    lastSentAt.current = 0;
    const timer = setInterval(flushAim, AIM_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [active, flushAim]);

  const status = matchStatus(match, seat, connected);
  const result = match.phase === "result";
  const canOpenGuide = onGuide !== undefined && (match.phase === "waiting" || result);

  return (
    <Dialog
      title="Bóng bàn"
      open
      closeLabel="Rời bàn"
      closeButtonSize="lg"
      scrim="plain"
      headerAction={
        canOpenGuide ? (
          <>
            <Button variant="icon" size="sm" shape="pill" aria-label="Hướng dẫn và tập thử" onClick={onGuide}>
              <Icon icon={CircleHelp} size={16} />
            </Button>
            <Button
              variant="icon"
              size="sm"
              shape="pill"
              aria-label="Bảng xếp hạng"
              title="Bảng xếp hạng"
              onClick={onStandings}
            >
              <Icon icon={Trophy} size={16} />
            </Button>
          </>
        ) : undefined
      }
      onOpenChange={(open) => {
        if (!open) onLeave();
      }}
    >
      <div className={styles.game}>
        <TableTennisScoreboard
          near={{ name: "Bạn", score: self?.score ?? 0, serving: active && match.serving === seat }}
          far={{
            name: opponent?.name ?? "Đối thủ",
            score: opponent?.score ?? 0,
            serving: active && match.serving !== seat,
          }}
        />

        <TableTennisCheerTicker cheers={cheers} />

        <div className={styles.tray}>
          <TableTennisPad
            controls={controls}
            active={active}
            thumbX={active ? controls.aim : serverX}
            court={{
              near: { swingSeq: Math.max(serverSeq, predictedSeq) },
              far: opponent ? { swingSeq: opponent.swingSeq } : null,
              flip: seat === "north",
              motion,
              live: connected,
              rally: match.rally,
              status,
              target: active ? controls.aim : null,
              action: result ? (
                <Button
                  size="md"
                  onClick={() => onRematch(match.matchId)}
                  disabled={!connected || self?.ready}
                >
                  <Icon icon={self?.ready ? Hourglass : RotateCcw} size={16} />
                  {self?.ready ? "Chờ đối thủ" : "Chơi lại"}
                </Button>
              ) : undefined,
            }}
          />
        </div>
      </div>
    </Dialog>
  );
}
