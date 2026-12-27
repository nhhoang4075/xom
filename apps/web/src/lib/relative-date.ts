export const relativeTime = new Intl.RelativeTimeFormat("vi", { numeric: "auto" });

export function formatRelativeDate(createdAt: string): string {
  const seconds = Math.round((Date.parse(createdAt) - Date.now()) / 1000);
  const absolute = Math.abs(seconds);
  if (absolute < 60) return "Dưới 1 phút trước";
  if (absolute < 60 * 60) return relativeTime.format(Math.round(seconds / 60), "minute");
  if (absolute < 24 * 60 * 60) return relativeTime.format(Math.round(seconds / (60 * 60)), "hour");
  if (absolute < 7 * 24 * 60 * 60) return relativeTime.format(Math.round(seconds / (24 * 60 * 60)), "day");
  if (absolute < 30 * 24 * 60 * 60)
    return relativeTime.format(Math.round(seconds / (7 * 24 * 60 * 60)), "week");
  if (absolute < 365 * 24 * 60 * 60)
    return relativeTime.format(Math.round(seconds / (30 * 24 * 60 * 60)), "month");
  return relativeTime.format(Math.round(seconds / (365 * 24 * 60 * 60)), "year");
}
