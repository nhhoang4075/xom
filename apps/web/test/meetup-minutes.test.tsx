import { expect, test } from "bun:test";
import type { Meetup } from "@xom/protocol";
import { Window } from "happy-dom";
import { act } from "react";
import { MeetupMinutes } from "#src/app/s/[spaceId]/_components/calendar/meetup-minutes.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { noteTitle } from "#src/lib/collab/note-title.ts";

const HOUR = 60 * 60_000;
const NOTE = "0199c1a2-7b3c-7def-8abc-012320261223";

const meetup = (startsInMs: number, overrides: Partial<Meetup> = {}) =>
  ({
    meetupId: "m",
    title: "Họp tuần",
    startsAt: new Date(Date.now() + startsInMs).toISOString(),
    endsAt: new Date(Date.now() + startsInMs + HOUR).toISOString(),
    occurrence: "2026-12-23",
    rrule: null,
    cancelledAt: null,
    createNotes: true,
    notesCollabDocId: null,
    ...overrides,
  }) as Meetup;

async function withMinutes(
  event: Meetup,
  answers: (string | null)[],
  run: (page: {
    text: () => string;
    wait: (ms: number) => Promise<void>;
    press: () => Promise<void>;
    opened: string[];
    requests: (string | undefined)[];
  }) => Promise<void> | void,
) {
  const browser = new Window({ url: "http://localhost" });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  const define = (name: string, value: unknown) => {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  };
  for (const name of ["window", "document", "navigator", "Node", "Element", "HTMLElement", "Event"])
    define(name, name === "window" ? browser : Reflect.get(browser, name));
  define("IS_REACT_ACT_ENVIRONMENT", true);
  const { getMeetup } = api;
  const requests: (string | undefined)[] = [];
  const opened: string[] = [];
  api.getMeetup = async (_meetupId, occurrence) => {
    requests.push(occurrence);
    return { ...event, notesCollabDocId: answers.shift() ?? null };
  };
  const { createRoot } = await import("react-dom/client");
  const host = browser.document.createElement("div");
  browser.document.body.appendChild(host);
  const root = createRoot(host as unknown as Element);
  const { body } = browser.document;
  const wait = (ms: number) =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, ms));
    });
  try {
    await act(async () => root.render(<MeetupMinutes meetup={event} onOpen={(id) => opened.push(id)} />));
    await run({
      text: () => body.textContent ?? "",
      wait,
      press: async () => {
        await act(async () => {
          body.querySelector("button")?.dispatchEvent(new browser.MouseEvent("click", { bubbles: true }));
        });
      },
      opened,
      requests,
    });
  } finally {
    await act(async () => root.unmount());
    api.getMeetup = getMeetup;
    browser.happyDOM.abort();
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
}

test("an upcoming event says when its minutes open and asks nothing yet", async () => {
  for (const startsIn of [HOUR, 60 * 24 * HOUR])
    await withMinutes(meetup(startsIn), [], async (page) => {
      await page.wait(20);
      expect(page.text()).toBe("Biên bảnMở khi sự kiện bắt đầu");
      expect(page.requests).toEqual([]);
    });
});

test("the minutes appear by themselves when the event starts while it is being viewed", async () => {
  await withMinutes(meetup(150, { rrule: "FREQ=WEEKLY" }), [NOTE], async (page) => {
    expect(page.text()).not.toContain("Mở biên bản");
    await page.wait(250);
    expect(page.text()).toBe("Biên bảnMở biên bản");
    expect(page.requests).toEqual(["2026-12-23"]);
    await page.press();
    expect(page.opened).toEqual([NOTE]);
  });
});

test("it asks again when the server's clock has not reached the start yet", async () => {
  await withMinutes(meetup(0), [null, NOTE], async (page) => {
    await page.wait(100);
    expect(page.text()).toBe("");
    await page.wait(2100);
    expect(page.text()).toContain("Mở biên bản");
    expect(page.requests).toHaveLength(2);
  });
});

test("a finished event keeps its minutes; without the option there is nothing to show", async () => {
  await withMinutes(meetup(-3 * HOUR, { notesCollabDocId: NOTE, createNotes: false }), [], async (page) => {
    expect(page.text()).toContain("Mở biên bản");
  });
  for (const event of [
    meetup(HOUR, { createNotes: false }),
    meetup(-HOUR / 2, { createNotes: false }),
    meetup(HOUR, { cancelledAt: new Date().toISOString() }),
  ])
    await withMinutes(event, [], async (page) => {
      await page.wait(20);
      expect(page.text()).toBe("");
      expect(page.requests).toEqual([]);
    });
});

test("the note overlay is named after the event or the room", () => {
  const board = { roomName: "Phòng họp B", isMinutes: false, eventTitle: null };
  expect(noteTitle(board)).toBe("Ghi chú · Phòng họp B");
  expect(noteTitle({ ...board, roomName: undefined })).toBe("Ghi chú");
  expect(noteTitle({ roomName: undefined, isMinutes: true, eventTitle: "Họp tuần" })).toBe(
    "Biên bản · Họp tuần",
  );
  expect(noteTitle({ roomName: undefined, isMinutes: true, eventTitle: null })).toBe("Biên bản");
});
