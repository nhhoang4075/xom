"use client";

import { isLockableZone } from "@xom/core/rules/zone";
import { Button, Icon } from "@xom/ui";
import { CalendarDays, Lock, LockOpen, LogIn, LogOut, Square, Timer } from "lucide-react";
import { RHYTHM_LABELS, zoneRhythmNotice } from "#src/lib/world/focus-session-display.ts";
import type { ZoneView } from "#src/lib/world/model.ts";
import surface from "./hud-surface.module.css";
import styles from "./room-chip.module.css";

export function RoomChip({
  zone,
  eventTitle = null,
  eventTime = null,
  onLock,
  onUnlock,
  now = Date.now(),
  userId = null,
  canStartRhythm = false,
  canStopRhythm = false,
  offerRhythmJoin = true,
  rhythmWaiting = false,
  onStartRhythm,
  onStopRhythm,
  onJoinRhythm,
  onLeaveRhythm,
}: {
  zone: ZoneView | undefined;
  eventTitle?: string | null;
  eventTime?: string | null;
  onLock: () => void;
  onUnlock: () => void;
  now?: number;
  userId?: string | null;
  canStartRhythm?: boolean;
  canStopRhythm?: boolean;
  offerRhythmJoin?: boolean;
  rhythmWaiting?: boolean;
  onStartRhythm?: ((rhythm: "25_5" | "50_10") => void) | undefined;
  onStopRhythm?: (() => void) | undefined;
  onJoinRhythm?: (() => void) | undefined;
  onLeaveRhythm?: (() => void) | undefined;
}) {
  if (!zone) {
    return (
      <section className={`${surface.surface} ${styles.chip}`} aria-label="Phòng hiện tại">
        <div className={styles.line}>
          <strong>Sảnh</strong>
        </div>
      </section>
    );
  }

  return (
    <section className={`${surface.surface} ${styles.chip}`} aria-label="Phòng hiện tại" aria-live="polite">
      <div className={`${styles.line} ${styles.between}`}>
        <strong className={surface.ellipsis} title={zone.name}>
          {zone.name}
        </strong>
        {isLockableZone(zone.mapKey) ? (
          <Button
            variant="icon"
            size="sm"
            shape="pill"
            className={zone.locked ? `${styles.lockButton} ${styles.locked}` : styles.lockButton}
            aria-label="Khoá phòng"
            aria-pressed={zone.locked}
            tooltip={zone.locked ? "Mở khoá phòng" : "Khoá phòng"}
            onClick={() => (zone.locked ? onUnlock() : onLock())}
          >
            <Icon icon={zone.locked ? Lock : LockOpen} />
          </Button>
        ) : null}
      </div>
      {eventTitle !== null ? (
        <div className={styles.event}>
          <Icon icon={CalendarDays} size={16} />
          <span className={surface.ellipsis} title={eventTitle}>
            {`Đang có lịch: ${eventTitle}`}
          </span>
          {eventTime !== null ? <span className={styles.eventTime}>{eventTime}</span> : null}
        </div>
      ) : null}
      {zone.zoneRhythm ? (
        <div className={styles.rhythm} data-phase={zone.zoneRhythm.phase} role="status">
          <span className={styles.rhythmText}>
            <Icon icon={Timer} size={16} />
            {zoneRhythmNotice(zone.zoneRhythm, now)}
          </span>
          <span className={styles.rhythmActions}>
            {userId !== null && zone.zoneRhythm.participantIds.includes(userId) ? (
              <Button
                variant="icon"
                size="sm"
                shape="pill"
                className={`${styles.rhythmIcon} ${styles.leave}`}
                aria-label="Rời nhịp"
                tooltip="Rời nhịp"
                disabled={rhythmWaiting}
                onClick={onLeaveRhythm}
              >
                <Icon icon={LogOut} size={16} />
              </Button>
            ) : offerRhythmJoin ? (
              <Button
                variant="icon"
                size="sm"
                shape="pill"
                className={`${styles.rhythmIcon} ${styles.join}`}
                aria-label="Nhập nhịp"
                tooltip="Nhập nhịp"
                disabled={rhythmWaiting}
                onClick={onJoinRhythm}
              >
                <Icon icon={LogIn} size={16} />
              </Button>
            ) : null}
            {canStopRhythm ? (
              <Button
                variant="icon"
                size="sm"
                shape="pill"
                className={`${styles.rhythmIcon} ${styles.stop}`}
                aria-label="Tắt nhịp"
                tooltip="Tắt nhịp"
                disabled={rhythmWaiting}
                onClick={onStopRhythm}
              >
                <Icon icon={Square} size={16} />
              </Button>
            ) : null}
          </span>
        </div>
      ) : canStartRhythm ? (
        <div className={styles.rhythm}>
          <span className={styles.rhythmText}>
            <Icon icon={Timer} size={16} />
            Nhịp chung
          </span>
          <span className={styles.rhythmActions}>
            {(["25_5", "50_10"] as const).map((rhythm) => (
              <Button
                key={rhythm}
                variant="secondary"
                size="sm"
                shape="pill"
                disabled={rhythmWaiting}
                onClick={() => onStartRhythm?.(rhythm)}
              >
                {RHYTHM_LABELS[rhythm]}
              </Button>
            ))}
          </span>
        </div>
      ) : null}
    </section>
  );
}
