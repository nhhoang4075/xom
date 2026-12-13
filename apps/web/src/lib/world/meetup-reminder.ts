export const MEETUP_TOAST_MS = 30_000;

export function meetupStartingText(title: string, zoneName: string | undefined): string {
  const lead = `${title} bắt đầu sau 10 phút`;
  return zoneName ? `${lead} · ${zoneName}` : lead;
}
