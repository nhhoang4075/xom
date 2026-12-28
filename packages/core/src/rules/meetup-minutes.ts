const DATE_DIGITS = 8;
const OCCURRENCE_ID = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4})(\d{4})(\d{2})(\d{2})$/;

export interface MeetupOccurrenceRef {
  firstMeetupId: string;
  lastMeetupId: string;
  occurrence: string;
}

export function meetupOccurrencePrefix(meetupId: string): string {
  return meetupId.slice(0, -DATE_DIGITS);
}

export function meetupOccurrenceId(meetupId: string, occurrence: string): string {
  return meetupOccurrencePrefix(meetupId) + occurrence.replaceAll("-", "");
}

export function parseMeetupOccurrenceId(id: string): MeetupOccurrenceRef | null {
  const [, prefix, year, month, day] = OCCURRENCE_ID.exec(id) ?? [];
  if (!prefix) return null;
  return {
    firstMeetupId: prefix + "0".repeat(DATE_DIGITS),
    lastMeetupId: prefix + "f".repeat(DATE_DIGITS),
    occurrence: `${year}-${month}-${day}`,
  };
}

export function hasMinutes(
  occurrence: { startsAt: number; cancelledAt: number | null; createNotes: boolean },
  saved: boolean,
  now: number,
): boolean {
  if (now < occurrence.startsAt) return false;
  return saved || (occurrence.createNotes && occurrence.cancelledAt === null);
}
