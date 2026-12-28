import { validDuration } from "@xom/core/rules";

const DAY_MINUTES = 24 * 60;
const FALLBACK_MINUTES = 60;

const minutesOf = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));

const clockOf = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

const spanMinutes = (from: string, to: string) =>
  (minutesOf(to) - minutesOf(from) + DAY_MINUTES) % DAY_MINUTES || DAY_MINUTES;

const allowed = (minutes: number) => validDuration(0, minutes * 60_000);

export function shiftedEnd(from: string, to: string, nextFrom: string): string {
  const span = spanMinutes(from, to);
  return clockOf((minutesOf(nextFrom) + (allowed(span) ? span : FALLBACK_MINUTES)) % DAY_MINUTES);
}

export function spanSummary(from: string, to: string): { text: string; allowed: boolean } {
  const span = spanMinutes(from, to);
  const hours = Math.floor(span / 60);
  const minutes = span % 60;
  const length = [hours ? `${hours} giờ` : "", minutes ? `${minutes} phút` : ""].filter(Boolean).join(" ");
  const parts = [to <= from ? "Kết thúc hôm sau" : "", `${to <= from ? "kéo" : "Kéo"} dài ${length}`];
  if (!allowed(span)) parts.push("chỉ được từ 5 phút đến 12 giờ");
  return { text: parts.filter(Boolean).join(", "), allowed: allowed(span) };
}
