"use client";

import type { MediaNetworkQuality } from "@xom/core/ports/media-client";
import { useEffect, useRef } from "react";
import { useDeviceSettings } from "#src/hooks/use-device-settings.ts";
import { suggestsSaver } from "#src/lib/media/send-quality.ts";
import { useToast } from "#src/providers/toast.tsx";
import { useMedia } from "#src/providers/use-media.ts";

export function NetworkHint() {
  const { network } = useMedia();
  const [settings, patch] = useDeviceSettings();
  const { toast } = useToast();
  const previous = useRef<MediaNetworkQuality>("unknown");
  const sendQuality = useRef(settings.videoSend);
  sendQuality.current = settings.videoSend;

  useEffect(() => {
    const before = previous.current;
    previous.current = network;
    if (!suggestsSaver(before, network, sendQuality.current)) return;
    toast({
      message: "Mạng đang yếu. Chuyển sang Tiết kiệm?",
      action: { label: "Chuyển", onClick: () => patch({ videoSend: "saver" }) },
      timeout: 10000,
    });
  }, [network, patch, toast]);

  return null;
}
