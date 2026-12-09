import { TIMEZONES } from "@xom/protocol";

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

export function timeZoneOptions(now: Date = new Date()) {
  return TIMEZONES.map((zone) => ({ value: zone, label: `(${offsetOf(zone, now)}) ${zone}` }));
}
