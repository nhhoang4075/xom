"use client";

import { Icon, ProfilePhoto, type ProfilePhotoSize } from "@xom/ui";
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
  stream = null,
  photoSize: photoSizeProp,
}: {
  userId: string;
  name: string;
  photoKey?: string | null;
  speaking: boolean;
  micOn: boolean;
  self?: boolean;
  participant?: Pick<MediaParticipantView, "videoActive" | "attachVideo">;
  stream?: MediaStream | null;
  photoSize?: ProfilePhotoSize;
}) {
  const videoRef = useRef<HTMLDivElement>(null);
  const attach = useRef(participant?.attachVideo);
  attach.current = participant?.attachVideo;
  const showRemote = participant?.videoActive === true;
  const showVideo = showRemote || stream !== null;
  const preview = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (preview.current) preview.current.srcObject = stream;
  }, [stream]);
  const phone = usePhone();
  const photoSize = photoSizeProp ?? (phone ? 24 : 40);

  // biome-ignore lint/correctness/useExhaustiveDependencies: attach again only when the person or their video changes
  useEffect(() => {
    const element = videoRef.current;
    if (!showRemote || !element || !attach.current) return;
    return attach.current(element);
  }, [userId, showRemote]);

  return (
    <figure
      className={styles.tile}
      data-speaking={speaking || undefined}
      data-self={self || undefined}
      data-video={showVideo || undefined}
      aria-label={self ? SELF_LABEL : name}
    >
      {showRemote ? <div ref={videoRef} className={styles.video} /> : null}
      {stream ? (
        <div className={styles.video}>
          <video ref={preview} className={styles.mirrored} autoPlay muted playsInline />
        </div>
      ) : null}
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
        {speaking ? (
          <span className={styles.wave} aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        ) : null}
      </span>
    </figure>
  );
}
