import { expect, test } from "bun:test";

const source = await Bun.file(new URL("../../public/sw.js", import.meta.url)).text();

function serviceWorker() {
  type Listener = (event: object) => void;
  const listeners = new Map<string, Listener>();
  const shown: { actions?: unknown }[] = [];
  const opened: string[] = [];
  const self = {
    location: { origin: "https://xom.test", search: "" },
    addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
    registration: { showNotification: async (_title: string, options: object) => void shown.push(options) },
    clients: { matchAll: async () => [], openWindow: async (url: string) => void opened.push(url) },
  };
  new Function("self", source)(self);
  const emit = async (type: string, event: object) => {
    let work: Promise<unknown> | undefined;
    listeners.get(type)?.({ ...event, waitUntil: (promise: Promise<unknown>) => (work = promise) });
    await work;
  };
  const push = (payload: object) =>
    emit("push", { data: { json: () => ({ title: "Xóm", pushDeliveryId: "p1", ...payload }) } });
  return { emit, push, shown, opened };
}

test("an event reminder push offers Đi tới, which opens the room link", async () => {
  const worker = serviceWorker();
  await worker.push({ kind: "meetup_starting", url: "/s/a?goToMeetup=m&startsAt=1", data: { zoneId: "z" } });
  expect(worker.shown[0]?.actions).toEqual([{ action: "go-to", title: "Đi tới" }]);
  await worker.emit("notificationclick", {
    action: "go-to",
    notification: { ...worker.shown[0], close: () => {} },
  });
  expect(worker.opened).toEqual(["https://xom.test/s/a?goToMeetup=m&startsAt=1"]);
});

test("an event reminder without a room has no action", async () => {
  const worker = serviceWorker();
  await worker.push({ kind: "meetup_starting", url: "/s/a", data: { zoneId: null } });
  expect(worker.shown[0]?.actions).toBeUndefined();
});
