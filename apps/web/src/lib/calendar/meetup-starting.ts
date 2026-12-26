import { minutesUntilStart } from "@xom/core/rules";

export function meetupStartingText(
  meetup: { title: string; startsAt: number },
  zoneName: string | null,
  sentAt: number,
): string {
  const text = `${meetup.title} bắt đầu sau ${minutesUntilStart(meetup.startsAt, sentAt)} phút`;
  return zoneName ? `${text} · ${zoneName}` : text;
}
