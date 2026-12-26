import { expect, test } from "bun:test";
import { upcomingEvents } from "#src/lib/calendar/upcoming-events.ts";

test("upcoming events are sorted across xóms and exclude cancelled and past events", () => {
  const meetup = (minute: number, cancelledAt: string | null = null) => ({
    startsAt: new Date(minute * 60_000).toISOString(),
    cancelledAt,
  });
  const result = upcomingEvents(
    [
      { spaceName: "A", items: [meetup(40), meetup(1), meetup(20, "cancelled")] },
      { spaceName: "B", items: [meetup(10)] },
    ],
    5 * 60_000,
  );
  expect(result.map((event) => event.spaceName)).toEqual(["B", "A"]);
});
