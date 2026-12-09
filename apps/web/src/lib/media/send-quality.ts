import type { MediaNetworkQuality, MediaSendQuality } from "@xom/core/ports/media-client";

type Option = { value: MediaSendQuality; label: string };

const BASE: readonly [Option, Option, Option] = [
  { value: "auto", label: "Tự động" },
  { value: "saver", label: "Tiết kiệm" },
  { value: "standard", label: "Chuẩn" },
];
const HIGH: Option = { value: "high", label: "Cao" };

export function sendQualityOptions(
  network: MediaNetworkQuality,
  current: MediaSendQuality,
): readonly [Option, Option, Option] | readonly [Option, Option, Option, Option] {
  return network === "good" || current === "high" ? [...BASE, HIGH] : BASE;
}

export function suggestsSaver(
  previous: MediaNetworkQuality,
  next: MediaNetworkQuality,
  current: MediaSendQuality,
): boolean {
  return previous !== "poor" && next === "poor" && current !== "saver";
}
