"use client";

import type { Me } from "@xom/protocol";
import { Button, Icon } from "@xom/ui";
import { LayoutGrid } from "lucide-react";
import { Soon } from "#src/components/soon.tsx";
import { useDeviceSettings } from "#src/hooks/use-device-settings.ts";
import { useDeviceStream } from "#src/hooks/use-device-stream.ts";
import { usePhone } from "#src/hooks/use-media-query.ts";
import { useMedia } from "#src/providers/use-media.ts";
import surface from "./hud-surface.module.css";
import styles from "./video-strip.module.css";
import { VideoTile } from "./video-tile.tsx";

const MAX_TILES = 6;
const MAX_TILES_PHONE = 2;
const SELF_PREVIEW: MediaTrackConstraints = {
  width: { ideal: 640 },
  height: { ideal: 360 },
  frameRate: { ideal: 24 },
};

export function VideoStrip({ me }: { me: Me | null }) {
  const media = useMedia();
  const phone = usePhone();
  const [devices] = useDeviceSettings();
  const self = useDeviceStream("camera", media.localCamera, devices.cameraDeviceId, SELF_PREVIEW);
  const limit = (phone ? MAX_TILES_PHONE : MAX_TILES) - 1;
  const shown = media.participants.slice(0, limit);
  const hidden = media.participants.length - shown.length;
  const roomFailed = media.errors.some((error) => error.kind === "room");

  if (!me) return null;

  return (
    <>
      <VideoTile
        userId={me.userId}
        name={me.displayName}
        photoKey={me.photoKey}
        speaking={false}
        micOn={media.localMic}
        self
        stream={self.stream}
      />
      {roomFailed ? (
        <div className={styles.error} role="alert">
          <span>Không nối được video</span>
          <Button size="sm" onClick={() => media.clearError("room")}>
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
      {phone ? null : (
        <Soon className={styles.grid}>
          <Button
            variant="icon"
            size="sm"
            shape="pill"
            disabled
            className={surface.surface}
            aria-label="Xem lưới"
          >
            <Icon icon={LayoutGrid} size={16} />
          </Button>
        </Soon>
      )}
    </>
  );
}
