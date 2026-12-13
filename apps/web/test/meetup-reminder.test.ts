import { expect, test } from "bun:test";
import { meetupStartingText } from "#src/lib/world/meetup-reminder.ts";

test("the reminder toast names the event and, when known, its room", () => {
  expect(meetupStartingText("Workshop Git", "Sân khấu")).toBe("Workshop Git bắt đầu sau 10 phút · Sân khấu");
  expect(meetupStartingText("Workshop Git", undefined)).toBe("Workshop Git bắt đầu sau 10 phút");
});
