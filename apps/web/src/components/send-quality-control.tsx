"use client";

import type { MediaNetworkQuality, MediaSendQuality } from "@xom/core/ports/media-client";
import { SegmentedControl } from "@xom/ui";
import { sendQualityOptions } from "#src/lib/media/send-quality.ts";

export function SendQualityControl({
  network,
  value,
  onChange,
}: {
  network: MediaNetworkQuality;
  value: MediaSendQuality;
  onChange: (value: MediaSendQuality) => void;
}) {
  return (
    <SegmentedControl<MediaSendQuality>
      label="Chất lượng gửi đi"
      value={value}
      onValueChange={onChange}
      options={sendQualityOptions(network, value)}
    />
  );
}
