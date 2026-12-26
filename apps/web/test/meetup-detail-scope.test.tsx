import { expect, test } from "bun:test";
import type { Meetup } from "@xom/protocol";
import { renderToStaticMarkup } from "react-dom/server";
import { MeetupDetail } from "#src/app/s/[spaceId]/_components/calendar/meetup-detail.tsx";

const HOUR = 60 * 60_000;

const render = (overrides: Partial<Meetup>) =>
  renderToStaticMarkup(
    <MeetupDetail
      meetup={
        {
          title: "Họp tuần",
          description: "",
          kind: "meeting",
          host: { userId: "u", handle: "vy", displayName: "Vy", photoKey: null },
          startsAt: new Date(Date.now() + HOUR).toISOString(),
          endsAt: new Date(Date.now() + 2 * HOUR).toISOString(),
          rrule: null,
          cancelledAt: null,
          myRsvp: null,
          ...overrides,
        } as Meetup
      }
      rsvpRevision={0}
      zoneName={undefined}
      canManage
      onChange={() => {}}
      onCancelled={() => {}}
      onEdit={async () => {}}
    />,
  );

test("a repeating meetup can be edited or cancelled once or as a whole", () => {
  const html = render({ rrule: "FREQ=WEEKLY" });
  for (const label of ["Sửa lần này", "Sửa cả chuỗi", "Huỷ lần này", "Huỷ cả chuỗi"]) {
    expect(html).toContain(label);
  }
});

test("a one-off meetup offers one edit and one cancel", () => {
  const html = render({});
  expect(html).toContain("Sửa sự kiện");
  expect(html).toContain("Huỷ sự kiện");
  expect(html).not.toContain("lần này");
});

test("a cancelled occurrence offers neither", () => {
  const html = render({ rrule: "FREQ=WEEKLY", cancelledAt: new Date().toISOString() });
  expect(html).not.toContain("Sửa lần này");
  expect(html).not.toContain("Huỷ cả chuỗi");
});
