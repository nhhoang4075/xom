export function formatFocusElapsed(elapsedMs: number): string {
  const totalSeconds = Math.floor(Math.max(0, elapsedMs) / 1000);
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const minutes = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  const twoDigits = (value: number) => value.toString().padStart(2, "0");

  return hours > 0
    ? `${hours}:${twoDigits(minutes)}:${twoDigits(seconds)}`
    : `${twoDigits(totalMinutes)}:${twoDigits(seconds)}`;
}

export function focusSessionSummary(focusedMinutes: number): string {
  const minutes = Math.max(0, Math.floor(focusedMinutes));
  if (minutes === 0) return "Phiên tập trung: chưa đầy 1 phút";
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  const duration =
    hours > 0
      ? `${hours} giờ${remainingMinutes > 0 ? ` ${remainingMinutes} phút` : ""}`
      : `${remainingMinutes} phút`;
  return `Phiên tập trung: ${duration}`;
}
