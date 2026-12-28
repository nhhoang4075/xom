import { expect, test } from "bun:test";
import type { Meetup } from "@xom/protocol";
import { renderToStaticMarkup } from "react-dom/server";
import { MeetupDetail } from "#src/app/s/[spaceId]/_components/calendar/meetup-detail.tsx";

const HOUR = 60 * 60_000;

const meetup = (startsInMs: number): Meetup =>
  ({
    meetupId: "01a250b9-29a1-7614-b563-86c6d84afca2",
    spaceId: "01a250b9-29a1-7614-b563-86c6d84afca3",
    title: "Họp tuần",
    description: "",
    kind: "meeting",
    visibility: "members",
    host: { userId: "01a250b9-29a1-7614-b563-86c6d84afca4", handle: "vy", displayName: "Vy", photoKey: null },
    zoneId: "01a250b9-29a1-7614-b563-86c6d84afca5",
    startsAt: new Date(Date.now() + startsInMs).toISOString(),
    endsAt: new Date(Date.now() + startsInMs + HOUR).toISOString(),
    rrule: null,
    cancelledAt: null,
    rsvpCounts: { yes: 0, maybe: 0, no: 0 },
    myRsvp: null,
  }) as unknown as Meetup;

const render = (m: Meetup, onGoTo?: () => boolean) =>
  renderToStaticMarkup(
    <MeetupDetail
      meetup={m}
      timeZone="Asia/Ho_Chi_Minh"
      rsvpRevision={0}
      zoneName="Phòng họp A"
      canManage={false}
      onChange={() => {}}
      onCancelled={() => {}}
      onOpenMinutes={() => {}}
      {...(onGoTo ? { onGoTo } : {})}
    />,
  );

test("an upcoming meetup in a room offers Đi tới next to the room", () => {
  expect(render(meetup(HOUR), () => true)).toMatch(/Phòng họp A<\/span><button[^>]*aria-label="Đi tới"/);
});

test("Đi tới is left out without a way to walk or once the meetup has ended", () => {
  expect(render(meetup(HOUR))).not.toContain("Đi tới");
  expect(render(meetup(-3 * HOUR), () => true)).not.toContain("Đi tới");
});
