"use client";

import { Icon, ProfilePhoto } from "@xom/ui";
import { MicOff } from "lucide-react";
import { useEffect, useRef } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { usePhone } from "#src/hooks/use-media-query.ts";
import type { MediaParticipantView } from "#src/lib/media/types.ts";
import styles from "./video-tile.module.css";

export const SELF_LABEL = "Bạn";

export function VideoTile({
  userId,
  name,
  photoKey,
  speaking,
  micOn,
  self = false,
  participant,
}: {
  userId: string;
  name: string;
  photoKey?: string | null;
  speaking: boolean;
  micOn: boolean;
  self?: boolean;
  participant?: Pick<MediaParticipantView, "videoActive" | "attachVideo">;
}) {
  const videoRef = useRef<HTMLDivElement>(null);
  const attach = useRef(participant?.attachVideo);
  attach.current = participant?.attachVideo;
  const showVideo = participant?.videoActive === true;
  const photoSize = usePhone() ? 24 : 40;

  // biome-ignore lint/correctness/useExhaustiveDependencies: attach again only when the person or their video changes
  useEffect(() => {
    const element = videoRef.current;
    if (!showVideo || !element || !attach.current) return;
    return attach.current(element);
  }, [userId, showVideo]);

  return (
    <figure
      className={styles.tile}
      data-speaking={speaking || undefined}
      data-self={self || undefined}
      data-video={showVideo || undefined}
      aria-label={self ? SELF_LABEL : name}
    >
      {showVideo ? <div ref={videoRef} className={styles.video} /> : null}
      {showVideo ? null : (
        <span className={styles.photo}>
          {self ? (
            <Avatar photoKey={photoKey ?? null} displayName={name} userId={userId} size={photoSize} />
          ) : (
            <ProfilePhoto userId={userId} name={name} size={photoSize} />
          )}
        </span>
      )}
      <span className={styles.name}>
        <span className={styles.label}>{self ? SELF_LABEL : name}</span>
        {micOn ? null : <Icon icon={MicOff} size={16} label="Đang tắt micro" />}
      </span>
    </figure>
  );
}
