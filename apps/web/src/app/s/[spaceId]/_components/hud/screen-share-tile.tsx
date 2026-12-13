"use client";

import { Icon } from "@xom/ui";
import { MonitorUp } from "lucide-react";
import { useEffect, useRef } from "react";
import type { MediaParticipantView } from "#src/lib/media/types.ts";
import styles from "./screen-share-tile.module.css";

export function ScreenShareTile({
  participant,
  size = "strip",
  onEnlarge,
}: {
  participant: Pick<
    MediaParticipantView,
    "userId" | "displayName" | "screenShareActive" | "attachScreenShare"
  >;
  size?: "strip" | "stage";
  onEnlarge?: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const attachRef = useRef(participant.attachScreenShare);
  attachRef.current = participant.attachScreenShare;
  const active = participant.screenShareActive;

  useEffect(() => {
    const element = hostRef.current;
    if (!active || !element) return;
    return attachRef.current(element);
  }, [active]);

  const title = `Màn hình của ${participant.displayName}`;
  return (
    <figure
      className={`${styles.tile} ${size === "stage" ? styles.stage : styles.strip}`}
      data-screen-share=""
      aria-label={title}
    >
      <div ref={hostRef} className={styles.video} />
      <span className={styles.label}>
        <Icon icon={MonitorUp} size={16} />
        <span className={styles.labelText}>{title}</span>
      </span>
      {onEnlarge ? (
        <button
          type="button"
          className={styles.enlarge}
          aria-label={`Phóng to ${title}`}
          onClick={onEnlarge}
        />
      ) : null}
    </figure>
  );
}
