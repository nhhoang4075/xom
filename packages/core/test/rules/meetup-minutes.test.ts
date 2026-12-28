import { describe, expect, test } from "bun:test";
import { noteDocName, parseCollabDocName } from "#src/rules/collab-doc-name.ts";
import {
  hasMinutes,
  meetupOccurrenceId,
  meetupOccurrencePrefix,
  parseMeetupOccurrenceId,
} from "#src/rules/meetup-minutes.ts";

const MEETUP = "0199c1a2-7b3c-7def-8abc-0123456789ab";
const SPACE = "0199c1a2-7b3c-7def-8abc-ba9876543210";

describe("the id of one occurrence of a meetup", () => {
  test("names the meetup and the date, and is a valid note name", () => {
    const id = meetupOccurrenceId(MEETUP, "2026-12-28");
    expect(id).toBe("0199c1a2-7b3c-7def-8abc-012320261228");
    expect(id.startsWith(meetupOccurrencePrefix(MEETUP))).toBe(true);
    expect(parseCollabDocName(noteDocName(SPACE, id))).toEqual({
      spaceId: SPACE,
      kind: "note",
      collabDocId: id,
    });
    expect(meetupOccurrenceId(MEETUP, "2026-12-29")).not.toBe(id);
  });

  test("reads back to the date and to a range that holds the meetup", () => {
    const ref = parseMeetupOccurrenceId(meetupOccurrenceId(MEETUP, "2026-12-28"));
    expect(ref?.occurrence).toBe("2026-12-28");
    expect(ref && ref.firstMeetupId <= MEETUP && MEETUP <= ref.lastMeetupId).toBe(true);
    expect(parseMeetupOccurrenceId(MEETUP)).toBeNull();
    expect(parseMeetupOccurrenceId("20261228")).toBeNull();
  });
});

describe("when an occurrence has minutes (F-COL-03)", () => {
  const live = { startsAt: 1000, cancelledAt: null, createNotes: true };

  test("from the start on when the host turned them on, never before", () => {
    expect(hasMinutes(live, false, 999)).toBe(false);
    expect(hasMinutes(live, true, 999)).toBe(false);
    expect(hasMinutes(live, false, 1000)).toBe(true);
    expect(hasMinutes({ ...live, createNotes: false }, false, 1000)).toBe(false);
  });

  test("written minutes stay when they are turned off or the event is cancelled; empty ones do not", () => {
    for (const changed of [
      { ...live, createNotes: false },
      { ...live, cancelledAt: 1500 },
    ]) {
      expect(hasMinutes(changed, true, 2000)).toBe(true);
      expect(hasMinutes(changed, false, 2000)).toBe(false);
    }
  });
});
