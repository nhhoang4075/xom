import { expect, test } from "bun:test";
import type { MeetupAttendance as Attendee, Meetup } from "@xom/protocol";
import { Window } from "happy-dom";
import { act } from "react";
import { MeetupAttendance } from "#src/app/s/[spaceId]/_components/calendar/meetup-attendance.tsx";
import { api } from "#src/lib/api/endpoints.ts";

const HOUR = 60 * 60_000;

const meetup = (overrides: Partial<Meetup> = {}) =>
  ({
    meetupId: "m",
    startsAt: new Date(Date.now() - 2 * HOUR).toISOString(),
    endsAt: new Date(Date.now() - HOUR).toISOString(),
    occurrence: "2026-12-23",
    rrule: null,
    cancelledAt: null,
    zoneId: "z",
    reserveZone: true,
    ...overrides,
  }) as Meetup;

const person = (userId: string, displayName: string, minutes: number, onTime: boolean) => ({
  user: { userId, handle: userId, displayName, photoKey: null },
  firstSeenAt: new Date().toISOString(),
  minutes,
  onTime,
});

async function withAttendance(
  event: Meetup,
  load: () => Promise<{ items: Attendee[] }>,
  run: (page: {
    text: () => string;
    rows: () => string[];
    requests: [string, string | undefined][];
    press: (label: string) => Promise<void>;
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
  const { listAttendance } = api;
  const requests: [string, string | undefined][] = [];
  api.listAttendance = async (meetupId, occurrence) => {
    requests.push([meetupId, occurrence]);
    return load();
  };
  const { createRoot } = await import("react-dom/client");
  const host = browser.document.createElement("div");
  browser.document.body.appendChild(host);
  const root = createRoot(host as unknown as Element);
  const { body } = browser.document;
  try {
    await act(async () => root.render(<MeetupAttendance meetup={event} />));
    await run({
      text: () => body.textContent ?? "",
      rows: () => [...body.querySelectorAll("li")].map((row) => row.textContent ?? ""),
      requests,
      press: async (label) => {
        const button = [...body.querySelectorAll("button")].find((element) => element.textContent === label);
        if (!button) throw new Error(`No button ${label}`);
        await act(async () => {
          button.dispatchEvent(new browser.MouseEvent("click", { bubbles: true }));
        });
      },
    });
  } finally {
    await act(async () => root.unmount());
    api.listAttendance = listAttendance;
    browser.happyDOM.abort();
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
}

test("a finished event lists who attended, for how long and who was on time", async () => {
  const items = [person("a", "An", 45, true), person("b", "Bình", 12, false)];
  await withAttendance(
    meetup(),
    async () => ({ items }),
    (page) => {
      expect(page.text()).toContain("Người tham dự · 2");
      expect(page.rows()).toEqual([expect.stringContaining("An"), expect.stringContaining("Bình")]);
      expect(page.rows()[0]).toContain("45 phút");
      expect(page.rows()[0]).toContain("Đúng giờ");
      expect(page.rows()[1]).toContain("12 phút");
      expect(page.rows()[1]).not.toContain("Đúng giờ");
      expect(page.requests).toEqual([["m", undefined]]);
    },
  );
});

test("a repeating event asks for the occurrence being viewed", async () => {
  await withAttendance(
    meetup({ rrule: "FREQ=WEEKLY" }),
    async () => ({ items: [] }),
    (page) => {
      expect(page.requests).toEqual([["m", "2026-12-23"]]);
      expect(page.text()).toContain("Chưa ghi nhận ai tham dự.");
    },
  );
});

test("an event that has not ended or was cancelled shows no attendance", async () => {
  const running = meetup({ endsAt: new Date(Date.now() + HOUR).toISOString() });
  for (const event of [running, meetup({ cancelledAt: new Date().toISOString() })])
    await withAttendance(
      event,
      async () => ({ items: [] }),
      (page) => {
        expect(page.text()).toBe("");
        expect(page.requests).toEqual([]);
      },
    );
});

test("an event without a reserved room says attendance is not counted", async () => {
  for (const event of [meetup({ reserveZone: false }), meetup({ zoneId: null })])
    await withAttendance(
      event,
      async () => ({ items: [] }),
      (page) => {
        expect(page.text()).toContain("Sự kiện không giữ phòng nên không tính tham dự.");
        expect(page.requests).toEqual([]);
      },
    );
});

test("a failed load can be retried", async () => {
  let calls = 0;
  await withAttendance(
    meetup(),
    async () => {
      calls += 1;
      if (calls === 1) throw new Error("offline");
      return { items: [person("a", "An", 30, true)] };
    },
    async (page) => {
      expect(page.text()).toContain("Không tải được danh sách tham dự.");
      await page.press("Thử lại");
      expect(page.rows()).toHaveLength(1);
    },
  );
});

async function withCapturedRetries(run: (retry: () => Promise<boolean>) => Promise<void>) {
  const original = globalThis.setTimeout;
  const waiting: (() => void)[] = [];
  globalThis.setTimeout = ((callback: () => void, delay?: number) => {
    if (delay !== 30_000) return original(callback, delay);
    waiting.push(callback);
    return original(() => {}, 0);
  }) as typeof setTimeout;
  try {
    await run(async () => {
      const next = waiting.pop();
      if (!next) return false;
      await act(async () => next());
      return true;
    });
  } finally {
    globalThis.setTimeout = original;
  }
}

test("an empty list is fetched again while the event ended recently", async () => {
  let calls = 0;
  const justEnded = meetup({ endsAt: new Date(Date.now() - 10_000).toISOString() });
  await withCapturedRetries((retry) =>
    withAttendance(
      justEnded,
      async () => {
        calls += 1;
        if (calls === 2) throw new Error("offline");
        return { items: calls < 3 ? [] : [person("a", "An", 30, true)] };
      },
      async (page) => {
        expect(await retry()).toBe(true);
        expect(page.text()).toContain("Chưa ghi nhận ai tham dự.");
        expect(await retry()).toBe(true);
        expect(page.rows()).toHaveLength(1);
        expect(await retry()).toBe(false);
      },
    ),
  );
});

test("an empty list of an old event is not fetched again", async () => {
  await withCapturedRetries((retry) =>
    withAttendance(
      meetup(),
      async () => ({ items: [] }),
      async () => {
        expect(await retry()).toBe(false);
      },
    ),
  );
});
