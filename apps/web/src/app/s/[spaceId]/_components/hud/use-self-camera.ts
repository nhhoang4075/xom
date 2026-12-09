"use client";

import { useDeviceSettings } from "#src/hooks/use-device-settings.ts";
import { useDeviceStream } from "#src/hooks/use-device-stream.ts";
import { useMedia } from "#src/providers/use-media.ts";

const SELF_PREVIEW: MediaTrackConstraints = {
  width: { ideal: 640 },
  height: { ideal: 360 },
  frameRate: { ideal: 24 },
};

export function useSelfCamera(): MediaStream | null {
  const media = useMedia();
  const [devices] = useDeviceSettings();
  return useDeviceStream("camera", media.localCamera, devices.cameraDeviceId, SELF_PREVIEW).stream;
}
