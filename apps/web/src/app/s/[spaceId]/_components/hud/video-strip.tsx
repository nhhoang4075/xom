"use client";

import type { Me } from "@xom/protocol";
import { Button, Icon } from "@xom/ui";
import { LayoutGrid } from "lucide-react";
import { usePhone } from "#src/hooks/use-media-query.ts";
import { stripTiles } from "#src/lib/media/video-grid.ts";
import { useMedia } from "#src/providers/use-media.ts";
import surface from "./hud-surface.module.css";
import { ScreenShareTile } from "./screen-share-tile.tsx";
import { useSelfCamera } from "./use-self-camera.ts";
import styles from "./video-strip.module.css";
import { VideoTile } from "./video-tile.tsx";

const MAX_TILES = 6;
const MAX_TILES_PHONE = 2;
export function VideoStrip({
  me,
  onOpenGrid,
}: {
  me: Me | null;
  onOpenGrid?: (shareUserId?: string) => void;
}) {
  const media = useMedia();
  const phone = usePhone();
  const selfStream = useSelfCamera();
  const limit = (phone ? MAX_TILES_PHONE : MAX_TILES) - 1 - (media.localScreenShare ? 1 : 0);
  const { shares: sharers, cameras: shown, hidden } = stripTiles(media.participants, limit);
  const roomFailed = media.errors.some((error) => error.kind === "room");

  if (!me) return null;

  return (
    <>
      <VideoTile
        userId={me.userId}
        name={me.displayName}
        photoKey={me.photoKey}
        speaking={media.localSpeaking}
        micOn={media.localMic}
        self
        stream={selfStream}
      />
      {media.localScreenShare ? (
        <ScreenShareTile
          key={`screen-${me.userId}`}
          participant={{
            userId: me.userId,
            displayName: me.displayName,
            screenShareActive: true,
            attachScreenShare: media.attachScreenShare.bind(null, me.userId),
          }}
          size="strip"
          own={media.localScreenSurface !== "browser"}
          {...(onOpenGrid ? { onEnlarge: () => onOpenGrid(me.userId) } : {})}
        />
      ) : null}
      {sharers.map((person) => (
        <ScreenShareTile
          key={`screen-${person.userId}`}
          participant={person}
          size="strip"
          {...(onOpenGrid ? { onEnlarge: () => onOpenGrid(person.userId) } : {})}
        />
      ))}
      {roomFailed ? (
        <div className={styles.error} role="alert">
          <span>Không nối được video</span>
          <Button size="sm" onClick={media.retry}>
            Thử lại
          </Button>
        </div>
      ) : null}
      {shown.map((person) => (
        <VideoTile
          key={person.userId}
          userId={person.userId}
          name={person.displayName}
          speaking={person.speaking}
          micOn={person.micOn}
          participant={person}
        />
      ))}
      {hidden > 0 ? (
        <div className={`${surface.surface} ${styles.more}`} role="img" aria-label={`Thêm ${hidden} người`}>
          +{hidden}
        </div>
      ) : null}
      {onOpenGrid ? (
        <Button
          variant="icon"
          size="sm"
          shape="pill"
          className={`${surface.surface} ${styles.grid}`}
          aria-label="Xem lưới"
          data-video-grid-trigger
          onClick={() => onOpenGrid()}
        >
          <Icon icon={LayoutGrid} size={16} />
        </Button>
      ) : null}
    </>
  );
}
