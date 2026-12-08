const FALLBACK_ZONES = [
  "America/Los_Angeles",
  "America/New_York",
  "Asia/Bangkok",
  "Asia/Ho_Chi_Minh",
  "Asia/Seoul",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Europe/London",
  "Europe/Paris",
  "UTC",
];

function supportedZones(): string[] {
  try {
    if (typeof Intl !== "undefined" && typeof Intl.supportedValuesOf === "function") {
      return Intl.supportedValuesOf("timeZone");
    }
  } catch {
    return FALLBACK_ZONES;
  }
  return FALLBACK_ZONES;
}

function offsetOf(zone: string, now: Date): string {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      timeZoneName: "shortOffset",
    }).formatToParts(now);
    return parts.find((part) => part.type === "timeZoneName")?.value ?? "GMT";
  } catch {
    return "GMT";
  }
}

export function timeZoneOptions(current: string, now: Date = new Date()) {
  const zones = [...new Set(["Asia/Ho_Chi_Minh", current, ...supportedZones()])].sort();
  return zones.map((zone) => ({ value: zone, label: `(${offsetOf(zone, now)}) ${zone}` }));
}
