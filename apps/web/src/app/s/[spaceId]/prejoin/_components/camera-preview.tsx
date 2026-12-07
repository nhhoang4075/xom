"use client";

import type { Me } from "@xom/protocol";
import { Badge, Icon } from "@xom/ui";
import { Mic } from "lucide-react";
import { useEffect, useRef } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { MIC_LEVEL_BARS } from "#src/hooks/use-mic-level.ts";
import styles from "./camera-preview.module.css";

const BARS = [
  { id: "a", height: 6 },
  { id: "b", height: 10 },
  { id: "c", height: 14 },
  { id: "d", height: 18 },
  { id: "e", height: 12 },
  { id: "f", height: 8 },
  { id: "g", height: 5 },
  { id: "h", height: 4 },
];

export function CameraPreview({
  stream,
  mirrored,
  micLevel,
  micActive,
  me,
}: {
  stream: MediaStream | null;
  mirrored: boolean;
  micLevel: number;
  micActive: boolean;
  me: Me;
}) {
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (video.current) video.current.srcObject = stream;
  }, [stream]);

  return (
    <div className={styles.preview}>
      {stream ? (
        <video
          ref={video}
          className={styles.video}
          data-mirrored={mirrored || undefined}
          autoPlay
          muted
          playsInline
        />
      ) : (
        <div className={styles.off}>
          <Avatar photoKey={me.photoKey} displayName={me.displayName} userId={me.userId} size={64} />
          <span>Camera đang tắt</span>
        </div>
      )}
      <span
        className={styles.level}
        role="img"
        aria-label={micActive ? "Mức âm thanh micro" : "Micro đang tắt"}
      >
        <Icon icon={Mic} size={16} />
        <span className={styles.bars}>
          {BARS.slice(0, MIC_LEVEL_BARS).map(({ id, height }, index) => (
            <i key={id} style={{ height }} data-lit={(micActive && index < micLevel) || undefined} />
          ))}
        </span>
      </span>
      {stream && mirrored ? <Badge className={styles.mirror}>Ảnh phản chiếu</Badge> : null}
    </div>
  );
}
