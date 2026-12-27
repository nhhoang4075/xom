import { afterEach, beforeEach, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { act } from "react";
import type { Root } from "react-dom/client";
import { ChatPanel } from "#src/app/s/[spaceId]/_components/chat-panel.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { DmThreadStore } from "#src/lib/world/dm-thread-store.ts";
import { WorldModel } from "#src/lib/world/model.ts";

type Page = Awaited<ReturnType<typeof api.listSpaceChat>>;
const original = api.listSpaceChat;
const globals = new Map<string, PropertyDescriptor | undefined>();
const requests: Array<{
  options: Parameters<typeof api.listSpaceChat>[1];
  resolve: (page: Page) => void;
  reject: (error: Error) => void;
}> = [];
const noop = () => {};
let browser: Window;
let root: Root;
let container: HTMLElement;
let model: WorldModel;
let dmStore: DmThreadStore;

beforeEach(async () => {
  browser = new Window();
  for (const [name, value] of Object.entries({
    window: browser,
    document: browser.document,
    HTMLElement: browser.HTMLElement,
    Node: browser.Node,
    IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    globals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  const { createRoot } = await import("react-dom/client");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  model = new WorldModel();
  dmStore = new DmThreadStore();
  api.listSpaceChat = (_space, options) =>
    new Promise((resolve, reject) => requests.push({ options, resolve, reject }));
});

afterEach(async () => {
  api.listSpaceChat = original;
  await act(async () => root.unmount());
  requests.length = 0;
  await browser.happyDOM.abort();
  for (const [name, descriptor] of globals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
  globals.clear();
});

async function render(zoneId = "a", visible = true) {
  Object.defineProperty(model, "selfZoneId", { configurable: true, value: zoneId });
  await act(async () =>
    root.render(
      <ChatPanel
        spaceId="space"
        model={model}
        myRole="member"
        members={[]}
        dmStore={dmStore}
        visible={visible}
        zoneName={zoneId}
        directTarget={null}
        onSend={() => true}
        onSendDm={() => true}
        onOpenUser={noop}
        onDmUploading={noop}
        onRetry={noop}
        onActiveChannelChange={noop}
      />,
    ),
  );
}

async function answer(index: number, text: string, nextCursor: string | null = null) {
  const request = requests[index];
  if (!request) throw new Error("Expected a history request");
  await act(async () =>
    request.resolve({
      items: [
        {
          chatMessageId: text,
          text,
          spaceId: "space",
          channel: request.options.channel,
          zoneId: request.options.zoneId ?? null,
          toUserId: null,
          sender: { userId: "sender", displayName: "An", handle: "ann", photoKey: null },
          fileIds: [],
          chatImageIds: [],
          mentions: [],
          mentionAll: false,
          createdAt: "2026-12-27T04:00:00Z",
        },
      ],
      nextCursor,
    }),
  );
}

async function click(selector: string) {
  const button = container.querySelector<HTMLElement>(selector);
  if (!button) throw new Error(`Missing ${selector}`);
  await act(async () => button.click());
}

const older = '[data-testid="messages"] > button';
const latest = 'button[aria-label="Đến tin nhắn mới nhất"]';

function chatViewport() {
  const viewport = container.querySelector<HTMLElement>('[data-testid="messages"]');
  if (!viewport) throw new Error("Missing chat viewport");
  let top = 0;
  Object.defineProperties(viewport, {
    clientHeight: { value: 300 },
    scrollHeight: { get: () => viewport.querySelectorAll("[data-chat-bubble]").length * 600 },
    scrollTop: {
      get: () => top,
      set: (value: number) => {
        top = Math.max(0, Math.min(value, viewport.scrollHeight - viewport.clientHeight));
      },
    },
  });
  return viewport;
}

async function scroll(viewport: HTMLElement, top: number) {
  await act(async () => {
    viewport.scrollTop = top;
    viewport.dispatchEvent(new window.Event("scroll"));
  });
}

test("loading an older page preserves the bubble position even if the reader moves during loading", async () => {
  await render();
  await answer(0, "anchor", "older");
  const viewport = chatViewport();
  const bubble = viewport.querySelector<HTMLElement>("[data-chat-bubble]");
  if (!bubble) throw new Error("Missing bubble");
  let offset = 40;
  bubble.getBoundingClientRect = () => new window.DOMRect(0, offset - viewport.scrollTop, 100, 40);
  await scroll(viewport, 0);
  await click(older);
  await scroll(viewport, 80);
  offset += 510;
  await answer(1, "history");
  expect(viewport.scrollTop).toBe(590);
  expect(bubble.getBoundingClientRect().top).toBe(-40);
  expect(container.querySelector(older)).toBeNull();
});

test("the jump button only appears away from the bottom and resets for a different channel", async () => {
  await render();
  await answer(0, "history");
  const viewport = chatViewport();
  await scroll(viewport, 276);
  expect(container.querySelector(latest)).toBeNull();
  await scroll(viewport, 275);
  await click(latest);
  expect(viewport.scrollTop).toBe(300);
  expect(container.querySelector(latest)).toBeNull();
  await scroll(viewport, 0);
  expect(container.querySelector(latest)).not.toBeNull();
  await click('input[value="zone"]');
  expect(container.querySelector(latest)).toBeNull();
});

test("live messages follow the bottom without pulling a reader away from history", async () => {
  const observers = new Set<() => void>();
  globals.set("ResizeObserver", Object.getOwnPropertyDescriptor(globalThis, "ResizeObserver"));
  globalThis.ResizeObserver = class {
    private notify: () => void;
    constructor(callback: ResizeObserverCallback) {
      this.notify = () => callback([], this);
    }
    observe() {
      observers.add(this.notify);
    }
    unobserve() {
      observers.delete(this.notify);
    }
    disconnect() {
      observers.delete(this.notify);
    }
  };

  async function receive(text: string) {
    model.chat.push({
      channel: "space",
      chatMessageId: text,
      text,
      senderId: "sender",
      spaceId: "space",
      zoneId: null,
      toUserId: null,
      t: Date.now(),
      mentions: [],
      mentionAll: false,
      fileIds: [],
      chatImageIds: [],
    });
    await render();
    for (const notify of observers) notify();
  }

  await render();
  await answer(0, "history");
  const viewport = chatViewport();
  await scroll(viewport, 290);
  await receive("near bottom");
  expect(viewport.scrollTop).toBe(900);
  await scroll(viewport, 100);
  await receive("while reading");
  expect(viewport.scrollTop).toBe(100);
  await click(latest);
  await receive("back at bottom");
  expect(viewport.scrollTop).toBe(2100);
});

test("switching to the space clears zone history and ignores a late older page and its cursor", async () => {
  await render();
  await click('input[value="zone"]');
  await answer(1, "zone latest", "zone-cursor");
  await click(older);
  expect(requests[2]?.options).toEqual({ channel: "zone", zoneId: "a", cursor: "zone-cursor", limit: 50 });
  await click('input[value="space"]');
  expect(container.textContent).not.toContain("zone latest");
  expect(container.querySelector(older)).toBeNull();
  await answer(3, "space latest", "space-cursor");
  await answer(2, "zone older", "wrong-cursor");
  expect(container.textContent).not.toContain("zone older");
  await click(older);
  expect(requests[4]?.options).toEqual({ channel: "space", cursor: "space-cursor", limit: 50 });
  await answer(4, "space older");
  expect(container.textContent).toMatch(/space older.*space latest/);
});

test("a late failure from a previous visit to the same zone cannot change the current page", async () => {
  await render();
  await click('input[value="zone"]');
  await answer(1, "old visit", "older");
  await click(older);
  await render("b");
  await answer(3, "second zone");
  await render("a");
  await answer(4, "current visit", "current");
  await click(older);
  await act(async () => requests[2]?.reject(new Error("stale failure")));
  expect(container.textContent).not.toContain("stale failure");
  expect(container.querySelector<HTMLButtonElement>(older)?.disabled).toBe(true);
  await answer(5, "current page");
  expect(container.textContent).toContain("current page");
});

test("reopening the panel does not reuse an older page from before it closed", async () => {
  await render();
  await answer(0, "first visit", "next");
  await click(older);
  await render("a", false);
  await render();
  await answer(2, "reopened");
  await answer(1, "stale page");
  expect(container.textContent).toContain("reopened");
  expect(container.textContent).not.toContain("stale page");
});

test("moving between zones keeps the space channel and its pagination intact", async () => {
  await render();
  await answer(0, "space history", "continue");
  await render("b");
  expect(requests).toHaveLength(1);
  expect(container.textContent).toContain("space history");
  await click(older);
  await act(async () => requests[1]?.reject(new Error("page unavailable")));
  expect(container.textContent).toContain("page unavailable");
  await click(older);
  expect(requests[2]?.options).toEqual({ channel: "space", cursor: "continue", limit: 50 });
  await answer(2, "retry succeeded");
  expect(container.textContent).not.toContain("page unavailable");
  expect(container.textContent).toContain("retry succeeded");
});
