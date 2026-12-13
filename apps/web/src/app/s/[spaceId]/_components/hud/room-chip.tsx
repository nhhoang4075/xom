"use client";

import { isLockableZone } from "@xom/core/rules/zone";
import { Button, Icon } from "@xom/ui";
import { Lock, LockOpen } from "lucide-react";
import type { ZoneView } from "#src/lib/world/model.ts";
import surface from "./hud-surface.module.css";
import styles from "./room-chip.module.css";

export function RoomChip({
  zone,
  onLock,
  onUnlock,
}: {
  zone: ZoneView | undefined;
  onLock: () => void;
  onUnlock: () => void;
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
    </section>
  );
}
