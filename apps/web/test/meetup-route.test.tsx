import { expect, test } from "bun:test";
import type { Meetup } from "@xom/protocol";
import { Window } from "happy-dom";
import { act } from "react";
import { useLinkedMeetup } from "#src/hooks/use-linked-meetup.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { clearMeetupHref, meetupHref, sharedMeetupHref } from "#src/lib/calendar/meetup-route.ts";

const origin = "https://xom.test";
const spaceId = "0198a000-0000-7000-8000-0000000000c3";
const first = "0198a000-0000-7000-8000-0000000000d4";
const second = "0198a000-0000-7000-8000-0000000000d5";
const link = meetupHref(spaceId, first);

test("only canonical same-origin meetup links are clickable and unrelated route parameters survive Back", () => {
  expect(sharedMeetupHref(origin + link, origin)).toBe(link);
  expect(sharedMeetupHref("https://evil.test" + link, origin)).toBeNull();
  expect(sharedMeetupHref(origin + link + "&goTo=old", origin)).toBeNull();
  expect(sharedMeetupHref(origin + link + "&meetupId=" + second, origin)).toBeNull();
  expect(sharedMeetupHref(origin + link.replace(first, "invalid"), origin)).toBeNull();
  const third = meetupHref(spaceId, first, "2026-12-30");
  expect(sharedMeetupHref(origin + third, origin)).toBe(third);
  expect(sharedMeetupHref(origin + link + "&occurrence=mai", origin)).toBeNull();
  expect(clearMeetupHref(origin + third + "&board=keep")).toBe(`/s/${spaceId}?board=keep`);
  expect(clearMeetupHref(origin + link + "&board=keep#map")).toBe(`/s/${spaceId}?board=keep#map`);
});

let answer: (meetup: Meetup) => void = () => {};

function Linked({
  id,
  revision,
  occurrence = null,
}: {
  id: string;
  revision: number;
  occurrence?: string | null;
}) {
  const linked = useLinkedMeetup(spaceId, id, occurrence, "viewer", revision, true);
  answer = linked.replace;
  return <div>{linked.loading ? "Loading" : linked.unavailable ? "Unavailable" : linked.meetup?.title}</div>;
}

test("linked meetup rejects cross-space data and superseded authorization results", async () => {
  const browser = new Window({ url: origin });
  const globals: Record<string, unknown> = {
    window: browser,
    document: browser.document,
    navigator: browser.navigator,
    HTMLElement: browser.HTMLElement,
    Node: browser.Node,
    MutationObserver: browser.MutationObserver,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = Object.fromEntries(
    Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const original = api.getMeetup;
  const requests: Array<{ resolve: (meetup: Meetup) => void; reject: () => void }> = [];
  const asked: Array<string | undefined> = [];
  api.getMeetup = (_, occurrence) => {
    asked.push(occurrence);
    return new Promise((resolve, reject) => requests.push({ resolve, reject }));
  };
  const { createRoot } = await import("react-dom/client");
  const host = browser.document.createElement("div");
  browser.document.body.appendChild(host);
  const root = createRoot(host as unknown as Element);
  try {
    await act(async () => root.render(<Linked id={first} revision={0} />));
    await act(async () => root.render(<Linked id={second} revision={0} />));
    await act(async () =>
      requests[1]?.resolve({ meetupId: second, spaceId: "another", title: "Private" } as Meetup),
    );
    await act(async () => requests[0]?.resolve({ meetupId: first, spaceId, title: "Stale" } as Meetup));
    expect(host.textContent).toBe("Unavailable");
    await act(async () => root.render(<Linked id={first} revision={1} />));
    await act(async () => requests[2]?.resolve({ meetupId: first, spaceId, title: "Allowed" } as Meetup));
    expect(host.textContent).toBe("Allowed");
    await act(async () => root.render(<Linked id={first} revision={2} />));
    expect(host.textContent).toBe("Loading");
    await act(async () => requests[3]?.reject());
    expect(host.textContent).toBe("Unavailable");
    const later = { meetupId: first, spaceId, title: "Later", rrule: "FREQ=DAILY" } as Meetup;
    await act(async () => root.render(<Linked id={first} revision={2} occurrence="2026-12-30" />));
    await act(async () => requests[4]?.resolve(later));
    await act(async () => answer({ ...later, title: "First" }));
    expect(host.textContent).toBe("Later");
    expect(asked).toEqual([undefined, undefined, undefined, undefined, "2026-12-30"]);
  } finally {
    await act(async () => root.unmount());
    api.getMeetup = original;
    browser.happyDOM.abort();
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
