import { expect, test } from "bun:test";
import type { Meetup } from "@xom/protocol";
import { Window } from "happy-dom";
import { act } from "react";
import { useMeetups } from "#src/hooks/use-meetups.ts";
import { api } from "#src/lib/api/endpoints.ts";

const from = new Date("2026-12-20T00:00:00Z");
const to = new Date("2026-12-27T00:00:00Z");
const item = {
  meetupId: "one",
  spaceId: "space",
  startsAt: "2026-12-24T10:00:00Z",
  title: "Private meeting",
} as Meetup;

function Calendar({ revision }: { revision: number }) {
  const { meetups, loading } = useMeetups("space", from, to, true, revision);
  return <div>{loading ? "Loading" : meetups.map((meetup) => meetup.title).join(",")}</div>;
}

test("calendar invalidation hides the stale list and ignores an older reply", async () => {
  const browser = new Window({ url: "http://localhost" });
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
  const original = api.listMeetups;
  const requests: Array<(value: { items: Meetup[] }) => void> = [];
  api.listMeetups = () => new Promise((resolve) => requests.push(resolve));
  const { createRoot } = await import("react-dom/client");
  const host = browser.document.createElement("div");
  browser.document.body.appendChild(host);
  const root = createRoot(host as unknown as Element);
  try {
    await act(async () => root.render(<Calendar revision={0} />));
    await act(async () => requests[0]?.({ items: [item] }));
    expect(host.textContent).toContain(item.title);

    await act(async () => root.render(<Calendar revision={1} />));
    expect(host.textContent).toBe("Loading");
    await act(async () => root.render(<Calendar revision={2} />));
    await act(async () => requests[2]?.({ items: [] }));
    await act(async () => requests[1]?.({ items: [item] }));
    expect(requests).toHaveLength(3);
    expect(host.textContent).toBe("");
  } finally {
    await act(async () => root.unmount());
    api.listMeetups = original;
    browser.happyDOM.abort();
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
