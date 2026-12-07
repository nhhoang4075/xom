"use client";

import { Icon, Switch } from "@xom/ui";
import { Lock, LockOpen } from "lucide-react";
import type { ZoneView } from "#src/lib/world/model.ts";
import surface from "./hud-surface.module.css";
import styles from "./room-chip.module.css";

const MODE_LABELS: Record<string, string> = {
  talk: "Trò chuyện",
  quiet: "Yên lặng",
  stage: "Sân khấu",
};

export function RoomChip({
  zone,
  peopleCount,
  onLock,
  onUnlock,
}: {
  zone: ZoneView | undefined;
  peopleCount: number;
  onLock: () => void;
  onUnlock: () => void;
}) {
  if (!zone) {
    return (
      <section className={`${surface.surface} ${styles.chip}`} aria-label="Phòng hiện tại">
        <div className={styles.line}>
          <strong>Sảnh</strong>
          <span className={surface.muted}>· nói chuyện khi lại gần</span>
        </div>
      </section>
    );
  }

  return (
    <section className={`${surface.surface} ${styles.chip}`} aria-label="Phòng hiện tại" aria-live="polite">
      <div className={styles.line}>
        <strong className={surface.ellipsis} title={zone.name}>
          {zone.name}
        </strong>
        <span className={surface.muted}>· {MODE_LABELS[zone.mode] ?? zone.mode}</span>
      </div>
      <div className={`${styles.line} ${styles.between}`}>
        <span>{peopleCount} người</span>
        <span className={styles.lock}>
          <Icon icon={zone.locked ? Lock : LockOpen} size={16} />
          <Switch
            label="Khoá phòng"
            checked={zone.locked}
            onCheckedChange={(next) => (next ? onLock() : onUnlock())}
          />
        </span>
      </div>
    </section>
  );
}
