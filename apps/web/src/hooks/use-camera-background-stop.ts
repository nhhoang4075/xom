import type { CameraBackgroundStop } from "@xom/core/ports/media-client";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { CAMERA_BACKGROUND_STOP_TEXT, cameraBackgroundStop } from "#src/lib/media/camera-background.ts";
import { useToast } from "#src/providers/toast.tsx";

export function useCameraBackgroundStop(): CameraBackgroundStop | null {
  return useSyncExternalStore(cameraBackgroundStop.subscribe, cameraBackgroundStop.get, () => null);
}

export function useCameraBackgroundNotice(): void {
  const { toast } = useToast();
  const stop = useCameraBackgroundStop();
  const announced = useRef(stop);
  useEffect(() => {
    if (stop && stop !== announced.current) toast.info(CAMERA_BACKGROUND_STOP_TEXT[stop]);
    announced.current = stop;
  }, [stop, toast]);
}
