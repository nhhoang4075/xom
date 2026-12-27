"use client";

import { useCameraBackground } from "#src/hooks/use-camera-background.ts";
import { useDeviceSettings } from "#src/hooks/use-device-settings.ts";
import { useDeviceStream } from "#src/hooks/use-device-stream.ts";
import { cameraBackgroundOf } from "#src/lib/media/camera-background.ts";
import { useMedia } from "#src/providers/use-media.ts";

const SELF_PREVIEW: MediaTrackConstraints = {
  width: { ideal: 640 },
  height: { ideal: 360 },
  frameRate: { ideal: 24 },
};

const SELF_PREVIEW_WITH_BACKGROUND: MediaTrackConstraints = { ...SELF_PREVIEW, frameRate: { ideal: 30 } };

export function useSelfCamera(): MediaStream | null {
  const media = useMedia();
  const [settings] = useDeviceSettings();
  const published = media.localCameraStream as MediaStream | null;
  const own = useDeviceStream(
    "camera",
    media.localCamera && !published,
    settings.cameraDeviceId,
    cameraBackgroundOf(settings) ? SELF_PREVIEW_WITH_BACKGROUND : SELF_PREVIEW,
  ).stream;
  const preview = useCameraBackground(own, settings);
  return published ?? preview;
}
