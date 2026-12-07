import { useCallback, useEffect, useState } from "react";
import { type DeviceLists, listDevices, NO_DEVICES } from "#src/lib/device/enumerate-devices.ts";

export function useMediaDevices(): [DeviceLists, () => void] {
  const [devices, setDevices] = useState<DeviceLists>(NO_DEVICES);
  const refresh = useCallback(() => {
    listDevices()
      .then(setDevices)
      .catch(() => setDevices(NO_DEVICES));
  }, []);

  useEffect(() => {
    refresh();
    const media = navigator.mediaDevices;
    media?.addEventListener("devicechange", refresh);
    return () => media?.removeEventListener("devicechange", refresh);
  }, [refresh]);

  return [devices, refresh];
}
