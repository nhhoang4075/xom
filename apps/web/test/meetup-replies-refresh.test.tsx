import { expect, test } from "bun:test";
import type { Meetup, MeetupRsvp } from "@xom/protocol";
import { Window } from "happy-dom";
import { act } from "react";
import { MeetupDetail } from "#src/app/s/[spaceId]/_components/calendar/meetup-detail.tsx";
import { api } from "#src/lib/api/endpoints.ts";

const HOUR = 60 * 60_000;

const meetup = {
  meetupId: "m",
  spaceId: "s",
  title: "Họp tuần",
  description: "",
  kind: "meeting",
  visibility: "members",
  host: { userId: "u", handle: "vy", displayName: "Vy", photoKey: null },
  zoneId: null,
  reserveZone: false,
  startsAt: new Date(Date.now() + HOUR).toISOString(),
  endsAt: new Date(Date.now() + 2 * HOUR).toISOString(),
  occurrence: "2026-12-28",
  rrule: null,
  cancelledAt: null,
  rsvpCounts: { yes: 1, maybe: 0, no: 0 },
  myRsvp: "yes",
} as unknown as Meetup;

const reply = (answer: MeetupRsvp["answer"]): MeetupRsvp =>
  ({ user: meetup.host, answer, invited: false }) as unknown as MeetupRsvp;

test("the reply list updates when the live event arrives before the answer is saved", async () => {
  const browser = new Window({ url: "http://localhost" });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  const define = (name: string, value: unknown) => {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  };
  for (const name of ["window", "document", "navigator", "Node", "Element", "HTMLElement", "Event"])
    define(name, name === "window" ? browser : Reflect.get(browser, name));
  define("IS_REACT_ACT_ENVIRONMENT", true);
  const { listRsvps, setRsvp } = api;
  let saved: MeetupRsvp["answer"] = "yes";
  let respond: () => void = () => {};
  const pending: (() => void)[] = [];
  api.listRsvps = () =>
    new Promise((resolve) => {
      const items = [reply(saved)];
      pending.push(() => resolve({ items }));
    });
  const deliver = () =>
    act(async () => {
      for (const resolve of pending.splice(0)) resolve();
    });
  api.setRsvp = (_, answer) => {
    saved = answer;
    return new Promise((resolve) => {
      respond = () => resolve({ ...meetup, myRsvp: answer });
    });
  };
  const { createRoot } = await import("react-dom/client");
  const host = browser.document.createElement("div");
  browser.document.body.appendChild(host);
  const root = createRoot(host as unknown as Element);
  const { body } = browser.document;
  const view = (rsvpRevision: number) => (
    <MeetupDetail
      meetup={meetup}
      timeZone="Asia/Ho_Chi_Minh"
      rsvpRevision={rsvpRevision}
      zoneName={undefined}
      canManage={false}
      onChange={() => {}}
      onCancelled={() => {}}
      onOpenMinutes={() => {}}
    />
  );
  try {
    await act(async () => root.render(view(0)));
    await deliver();
    const maybe = [...body.querySelectorAll("button")].find((button) => button.textContent === "Có thể");
    if (!maybe) throw new Error("No maybe button");
    await act(async () => {
      maybe.dispatchEvent(new browser.MouseEvent("click", { bubbles: true }));
    });
    await act(async () => root.render(view(1)));
    await act(async () => respond());
    await deliver();
    expect(body.querySelector("li span[data-answer]")?.textContent).toContain("Có thể");
  } finally {
    await act(async () => root.unmount());
    Object.assign(api, { listRsvps, setRsvp });
    browser.happyDOM.abort();
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});
