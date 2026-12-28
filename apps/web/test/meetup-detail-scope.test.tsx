import { expect, mock, test } from "bun:test";
import type { Meetup } from "@xom/protocol";
import { Window } from "happy-dom";
import { act, useLayoutEffect } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { api } from "#src/lib/api/endpoints.ts";
import type { MeetupEditScope } from "#src/lib/calendar/meetup-changes.ts";

const radix = Bun.resolveSync("radix-ui", Bun.resolveSync("@xom/ui", import.meta.dir));
for (const user of ["@radix-ui/react-portal", "@radix-ui/react-presence", "@radix-ui/react-popper"]) {
  const layoutEffect = Bun.resolveSync("@radix-ui/react-use-layout-effect", Bun.resolveSync(user, radix));
  mock.module(layoutEffect, () => ({ useLayoutEffect }));
}
const { MeetupDetail } = await import("#src/app/s/[spaceId]/_components/calendar/meetup-detail.tsx");

const HOUR = 60 * 60_000;

type Handlers = {
  onEdit?: (meetup: Meetup, scope: MeetupEditScope) => Promise<void>;
  onCancelled?: (meetupId: string, scope: MeetupEditScope) => void;
};

const detail = (overrides: Partial<Meetup>, handlers: Handlers = {}) => (
  <MeetupDetail
    meetup={
      {
        meetupId: "m",
        title: "Họp tuần",
        description: "",
        kind: "meeting",
        host: { userId: "u", handle: "vy", displayName: "Vy", photoKey: null },
        startsAt: new Date(Date.now() + HOUR).toISOString(),
        endsAt: new Date(Date.now() + 2 * HOUR).toISOString(),
        occurrence: "2026-12-23",
        rrule: null,
        cancelledAt: null,
        myRsvp: null,
        ...overrides,
      } as Meetup
    }
    timeZone="Asia/Ho_Chi_Minh"
    rsvpRevision={0}
    zoneName={undefined}
    canManage
    onChange={() => {}}
    onCancelled={handlers.onCancelled ?? (() => {})}
    onOpenMinutes={() => {}}
    onEdit={handlers.onEdit ?? (async () => {})}
  />
);

const DOM_NAMES = [
  "window",
  "document",
  "navigator",
  "Node",
  "NodeFilter",
  "Element",
  "HTMLElement",
  "HTMLInputElement",
  "DocumentFragment",
  "Event",
  "CustomEvent",
  "FocusEvent",
  "KeyboardEvent",
  "MouseEvent",
  "MutationObserver",
  "ResizeObserver",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
] as const;

async function withDetail(
  overrides: Partial<Meetup>,
  run: (page: {
    labels: (role: string) => string[];
    choose: (action: string, item?: string) => Promise<void>;
    press: (label: string) => Promise<void>;
    text: () => string;
    edits: MeetupEditScope[];
    requests: (string | undefined)[];
    cancelled: MeetupEditScope[];
  }) => Promise<void>,
) {
  const browser = new Window({ url: "http://localhost" });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  const define = (name: string, value: unknown) => {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  };
  for (const name of DOM_NAMES) {
    const value = name === "window" ? browser : Reflect.get(browser, name);
    const isMethod = typeof value === "function" && /^[a-z]/.test(name);
    define(name, isMethod ? (value as (...args: unknown[]) => unknown).bind(browser) : value);
  }
  define("IS_REACT_ACT_ENVIRONMENT", true);
  const { cancelMeetup, listRsvps } = api;
  const edits: MeetupEditScope[] = [];
  const requests: (string | undefined)[] = [];
  const cancelled: MeetupEditScope[] = [];
  api.listRsvps = async () => ({ items: [] });
  api.cancelMeetup = async (_meetupId, occurrence) => {
    requests.push(occurrence);
  };
  const { createRoot } = await import("react-dom/client");
  const host = browser.document.createElement("div");
  browser.document.body.appendChild(host);
  const root = createRoot(host as unknown as Element);
  const { body } = browser.document;
  const press = async (label: string) => {
    const found = [...body.querySelectorAll('button, [role="menuitem"]')].filter(
      (element) => (element.getAttribute("aria-label") ?? element.textContent) === label,
    );
    const button = found.at(-1);
    if (!button) throw new Error(`No button ${label}`);
    await act(async () => {
      if (button.getAttribute("aria-haspopup") === "menu") {
        button.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      } else button.dispatchEvent(new browser.MouseEvent("click", { bubbles: true, cancelable: true }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  };
  try {
    await act(async () =>
      root.render(
        detail(overrides, {
          onEdit: async (_meetup, scope) => {
            edits.push(scope);
          },
          onCancelled: (_meetupId, scope) => cancelled.push(scope),
        }),
      ),
    );
    await run({
      labels: (role) => [...body.querySelectorAll(`[role="${role}"]`)].map((item) => item.textContent ?? ""),
      choose: async (action, item) => {
        await press(action);
        if (item) await press(item);
      },
      press,
      text: () => body.textContent ?? "",
      edits,
      requests,
      cancelled,
    });
  } finally {
    await act(async () => root.unmount());
    Object.assign(api, { cancelMeetup, listRsvps });
    browser.happyDOM.abort();
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
}

test("a repeating meetup can be edited once or as a whole", async () => {
  await withDetail({ rrule: "FREQ=WEEKLY" }, async (page) => {
    await page.choose("Sửa sự kiện");
    expect(page.labels("menuitem")).toEqual(["Sửa lần này", "Sửa cả chuỗi"]);
    await page.press("Sửa lần này");
    await page.choose("Sửa sự kiện", "Sửa cả chuỗi");
    expect(page.edits).toEqual(["occurrence", "series"]);
  });
});

test("a repeating meetup is cancelled once or as a whole, after a confirmation naming which", async () => {
  await withDetail({ rrule: "FREQ=WEEKLY" }, async (page) => {
    await page.choose("Huỷ sự kiện");
    expect(page.labels("menuitem")).toEqual(["Huỷ lần này", "Huỷ cả chuỗi"]);
    await page.press("Huỷ lần này");
    expect(page.text()).toContain('Lần này của "Họp tuần" sẽ bị huỷ với mọi người.');
    await page.press("Để sau");
    expect(page.requests).toEqual([]);

    await page.choose("Huỷ sự kiện", "Huỷ lần này");
    await page.press("Huỷ lần này");
    expect(page.requests).toEqual(["2026-12-23"]);

    await page.choose("Huỷ sự kiện", "Huỷ cả chuỗi");
    expect(page.text()).toContain('Các lần chưa kết thúc của "Họp tuần" sẽ bị huỷ với mọi người.');
    await page.press("Huỷ cả chuỗi");
    expect(page.requests).toEqual(["2026-12-23", undefined]);
    expect(page.cancelled).toEqual(["occurrence", "series"]);
  });
});

test("a one-off meetup offers one edit and one cancel", async () => {
  await withDetail({}, async (page) => {
    await page.choose("Sửa sự kiện");
    expect(page.edits).toEqual(["series"]);
    await page.choose("Huỷ sự kiện");
    expect(page.labels("menuitem")).toEqual([]);
    expect(page.text()).toContain("Huỷ sự kiện này?");
    expect(page.text()).not.toContain("lần này");
    await page.press("Huỷ sự kiện");
    expect(page.requests).toEqual([undefined]);
  });
});

test("a cancelled occurrence offers neither", () => {
  const html = renderToStaticMarkup(detail({ rrule: "FREQ=WEEKLY", cancelledAt: new Date().toISOString() }));
  expect(html).not.toContain("Sửa sự kiện");
  expect(html).not.toContain("Huỷ sự kiện");
});
