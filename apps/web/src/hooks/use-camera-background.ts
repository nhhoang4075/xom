import type { CameraBackgroundPreview } from "@xom/adapters/media/camera-background";
import type { DeviceSettings } from "@xom/protocol";
import { useEffect, useRef, useState } from "react";
import { cameraBackgroundOf, stopCameraBackground } from "#src/lib/media/camera-background.ts";

export function useCameraBackground(
  source: MediaStream | null,
  { backgroundBlur, backgroundImage }: Pick<DeviceSettings, "backgroundBlur" | "backgroundImage">,
): MediaStream | null {
  const [shown, setShown] = useState<{ source: MediaStream; stream: MediaStream } | null>(null);
  const preview = useRef<CameraBackgroundPreview | null>(null);
  const wanted = useRef({ backgroundBlur, backgroundImage });
  wanted.current = { backgroundBlur, backgroundImage };
  const enabled = backgroundBlur !== "off" || backgroundImage !== null;

  useEffect(() => {
    const background = cameraBackgroundOf(wanted.current);
    if (!source || !enabled || !background) return;
    let cancelled = false;
    let started: CameraBackgroundPreview | null = null;
    void import("@xom/adapters/media/camera-background").then(
      async ({ startCameraBackgroundPreview, stopReasonOf }) => {
        if (cancelled) return;
        try {
          started = await startCameraBackgroundPreview(source, background, () => {
            if (!cancelled) stopCameraBackground("too_slow");
          });
          if (cancelled) {
            await started.stop();
            return;
          }
          const latest = cameraBackgroundOf(wanted.current);
          if (latest) await started.switchTo(latest);
          preview.current = started;
          setShown({ source, stream: started.stream });
        } catch (error) {
          if (!cancelled) stopCameraBackground(stopReasonOf(error));
        }
      },
      () => {
        if (!cancelled) stopCameraBackground("load_failed");
      },
    );
    return () => {
      cancelled = true;
      preview.current = null;
      setShown(null);
      void started?.stop().catch(() => {});
    };
  }, [source, enabled]);

  useEffect(() => {
    const background = cameraBackgroundOf({ backgroundBlur, backgroundImage });
    if (!background) return;
    preview.current?.switchTo(background).catch(() => stopCameraBackground("load_failed"));
  }, [backgroundBlur, backgroundImage]);

  return enabled && shown?.source === source ? shown.stream : source;
}
