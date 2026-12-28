import { expect, mock, test } from "bun:test";
import type { CreateMeetupRequest, Meetup, UpdateMeetupRequest } from "@xom/protocol";
import { Window } from "happy-dom";
import { act, useLayoutEffect } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import type { WorldModel } from "#src/lib/world/model.ts";

const radix = Bun.resolveSync("radix-ui", Bun.resolveSync("@xom/ui", import.meta.dir));
for (const user of ["@radix-ui/react-portal", "@radix-ui/react-presence", "@radix-ui/react-popper"]) {
  const layoutEffect = Bun.resolveSync("@radix-ui/react-use-layout-effect", Bun.resolveSync(user, radix));
  mock.module(layoutEffect, () => ({ useLayoutEffect }));
}
const { MeetupDialog } = await import("#src/app/s/[spaceId]/_components/calendar/meetup-dialog.tsx");
type Edit = NonNullable<Parameters<typeof MeetupDialog>[0]["edit"]>;

const DOM_NAMES = [
  "window",
  "document",
  "navigator",
  "Node",
  "NodeFilter",
  "Element",
  "HTMLElement",
  "HTMLInputElement",
  "HTMLButtonElement",
  "HTMLFormElement",
  "HTMLSelectElement",
  "DocumentFragment",
  "Event",
  "CustomEvent",
  "MutationObserver",
  "ResizeObserver",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
] as const;

const model = { zones: new Map(), isZoneAreaOpen: () => true } as unknown as WorldModel;
const saved = {
  meetupId: "m",
  title: "Họp tuần",
  description: "",
  kind: "meeting",
  zoneId: null,
  reserveZone: false,
  startsAt: "2026-12-30T13:00:00.000Z",
  endsAt: "2026-12-30T14:00:00.000Z",
  occurrence: "2026-12-30",
  rrule: "FREQ=WEEKLY",
  timezone: "Asia/Ho_Chi_Minh",
  createNotes: true,
} as Meetup;

async function withDialog(
  edit: Edit | undefined,
  run: (page: {
    minutes: () => string | null | undefined;
    toggle: () => Promise<void>;
    save: () => Promise<void>;
    sent: (CreateMeetupRequest | UpdateMeetupRequest)[];
  }) => Promise<void>,
) {
  const browser = new Window({ url: "http://localhost" });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const name of [...DOM_NAMES, "IS_REACT_ACT_ENVIRONMENT"] as const) {
    const value =
      name === "IS_REACT_ACT_ENVIRONMENT" ? true : name === "window" ? browser : Reflect.get(browser, name);
    const isMethod = typeof value === "function" && /^[a-z]/.test(name);
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, {
      configurable: true,
      writable: true,
      value: isMethod ? (value as (...args: unknown[]) => unknown).bind(browser) : value,
    });
  }
  const { createMeetup, updateMeetup } = api;
  const sent: (CreateMeetupRequest | UpdateMeetupRequest)[] = [];
  api.createMeetup = async (_spaceId, body) => {
    sent.push(body);
    return saved;
  };
  api.updateMeetup = async (_meetupId, body) => {
    sent.push(body);
    return saved;
  };
  const { createRoot } = await import("react-dom/client");
  const host = browser.document.createElement("div");
  browser.document.body.appendChild(host);
  const root = createRoot(host as unknown as Element);
  const { body } = browser.document;
  const toggle = () =>
    [...body.querySelectorAll('[role="switch"]')].find((element) => {
      const label = body.querySelector(`label[for="${element.id}"]`) ?? element.closest("label");
      return (
        `${label?.textContent ?? ""}${element.getAttribute("aria-label") ?? ""}` ===
        "Tự mở ghi chú làm biên bản"
      );
    });
  try {
    await act(async () =>
      root.render(
        <MeetupDialog
          spaceId="s"
          initialDate="2026-12-30"
          timeZone="Asia/Ho_Chi_Minh"
          {...(edit ? { edit } : {})}
          model={model}
          open
          onOpenChange={() => {}}
          onSaved={() => {}}
        />,
      ),
    );
    await run({
      minutes: () => toggle()?.getAttribute("aria-checked"),
      toggle: async () => {
        await act(async () => {
          toggle()?.dispatchEvent(new browser.MouseEvent("click", { bubbles: true, cancelable: true }));
        });
      },
      save: async () => {
        await act(async () => {
          body
            .querySelector("form")
            ?.dispatchEvent(new browser.Event("submit", { bubbles: true, cancelable: true }));
        });
      },
      sent,
    });
  } finally {
    await act(async () => root.unmount());
    Object.assign(api, { createMeetup, updateMeetup });
    browser.happyDOM.abort();
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
}

test("minutes are off for a new event until the host turns them on", async () => {
  await withDialog(undefined, async (page) => {
    expect(page.minutes()).toBe("false");
    await page.toggle();
    expect(page.minutes()).toBe("true");
  });
});

test("editing the whole series sends only the change to the minutes", async () => {
  await withDialog({ meetup: saved, scope: "series" }, async (page) => {
    expect(page.minutes()).toBe("true");
    await page.toggle();
    await page.save();
    expect(page.sent).toEqual([{ createNotes: false }]);
  });
});

test("one occurrence of a series has no minutes switch of its own", async () => {
  await withDialog({ meetup: saved, scope: "occurrence" }, async (page) => {
    expect(page.minutes()).toBeUndefined();
  });
});
