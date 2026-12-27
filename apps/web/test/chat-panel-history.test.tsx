import { afterEach, beforeEach, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ChatMessageV2Dto, UserSummary } from "@xom/protocol";
import { Window } from "happy-dom";
import { act } from "react";
import type { Root } from "react-dom/client";
import { ChatPanel } from "#src/app/s/[spaceId]/_components/chat-panel.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { DmThreadStore } from "#src/lib/world/dm-thread-store.ts";
import { WorldModel } from "#src/lib/world/model.ts";

type Page = Awaited<ReturnType<typeof api.listSpaceChat>>;
const original = api.listSpaceChat;
const originalThreads = api.listDmThreads;
const originalMessages = api.listDmMessages;
const originalCreateImage = api.createChatImage;
const originalCompleteImage = api.completeChatImage;
const globals = new Map<string, PropertyDescriptor | undefined>();
const requests: Array<{
  options: Parameters<typeof api.listSpaceChat>[1];
  resolve: (page: Page) => void;
  reject: (error: Error) => void;
}> = [];
const noop = () => {};
const sent: Array<{ channel: string; text: string; mentions: readonly string[] }> = [];
let acceptSend: boolean;
let browser: Window;
let root: Root;
let container: HTMLElement;
let model: WorldModel;
let dmStore: DmThreadStore;
let client: QueryClient;

beforeEach(async () => {
  sent.length = 0;
  acceptSend = true;
  browser = new Window();
  for (const [name, value] of Object.entries({
    window: browser,
    document: browser.document,
    HTMLElement: browser.HTMLElement,
    requestAnimationFrame: browser.requestAnimationFrame.bind(browser),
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
  client = new QueryClient();
  api.listSpaceChat = (_space, options) =>
    new Promise((resolve, reject) => requests.push({ options, resolve, reject }));
});

afterEach(async () => {
  api.listSpaceChat = original;
  api.listDmThreads = originalThreads;
  api.listDmMessages = originalMessages;
  api.createChatImage = originalCreateImage;
  api.completeChatImage = originalCompleteImage;
  await act(async () => root.unmount());
  client.clear();
  requests.length = 0;
  await browser.happyDOM.abort();
  for (const [name, descriptor] of globals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
  globals.clear();
});

async function render(zoneId = "a", visible = true, recipient?: UserSummary) {
  Object.defineProperty(model, "selfZoneId", { configurable: true, value: zoneId });
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <ChatPanel
          spaceId="space"
          model={model}
          myRole="member"
          members={[{ user: an, role: "member", joinedAt: "2026-12-27T00:00:00Z", lastSeenAt: null }]}
          dmStore={dmStore}
          visible={visible}
          zoneName={zoneId}
          directTarget={recipient ? { user: recipient, nonce: 1 } : null}
          onSend={(channel, text, mentions) => {
            sent.push({ channel, text, mentions });
            return acceptSend;
          }}
          onSendDm={() => true}
          onOpenUser={noop}
          onDmUploading={noop}
          onRetry={noop}
          onActiveChannelChange={noop}
        />
      </QueryClientProvider>,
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

const an = { userId: "an", handle: "ann", displayName: "An", photoKey: null };
const mai = { userId: "mai", handle: "mai", displayName: "Mai", photoKey: null };

function composer() {
  const input = container.querySelector("textarea");
  if (!input) throw new Error("Missing composer");
  return input;
}

async function typeDraft(text: string) {
  const input = composer();
  const setter = Object.getOwnPropertyDescriptor(browser.HTMLTextAreaElement.prototype, "value")?.set;
  if (!setter) throw new Error("Missing textarea setter");
  await act(async () => {
    setter.call(input, text);
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
}

async function attachImage() {
  const input = container.querySelector('input[type="file"]');
  if (!input) throw new Error("Missing image picker");
  const file = new File(["image"], "photo.png", { type: "image/png" });
  Object.defineProperty(input, "files", { configurable: true, value: [file] });
  await act(async () => {
    input.dispatchEvent(new window.Event("change", { bubbles: true }));
  });
}

test("leaving a room restores the space draft and sending clears only the current room", async () => {
  await render();
  await typeDraft("space text");
  await click('input[value="zone"]');
  expect(composer().value).toBe("");
  await typeDraft("room a");
  await render("b");
  expect(composer().value).toBe("");
  await typeDraft("room b");
  await render("");
  expect(composer().value).toBe("space text");
  await render("a", false);
  await render("a");
  expect(composer().value).toBe("room a");
  await click('button[type="submit"]');
  expect(sent).toEqual([{ channel: "zone", text: "room a", mentions: [] }]);
  expect(composer().value).toBe("");
  await render("b");
  expect(composer().value).toBe("room b");
  await click('input[value="space"]');
  expect(composer().value).toBe("space text");
});

test("returning to a room before an upload finishes requires a new send without a second upload", async () => {
  const upload = Promise.withResolvers<{ chatImageId: string }>();
  let uploads = 0;
  api.createChatImage = async () => {
    uploads++;
    return { chatImageId: "image", uploadUrl: "data:text/plain,ok", uploadHeaders: {} };
  };
  api.completeChatImage = () => upload.promise;
  await render();
  await click('input[value="zone"]');
  await typeDraft("caption");
  await attachImage();
  await click('button[type="submit"]');
  expect(composer().disabled).toBe(true);
  await render("b");
  expect(composer().value).toBe("");
  expect(container.querySelectorAll("form img")).toHaveLength(0);
  await render("a");
  await act(async () => upload.resolve({ chatImageId: "image" }));
  expect(sent).toHaveLength(0);
  expect(composer().value).toBe("caption");
  expect(container.querySelectorAll("form img")).toHaveLength(1);
  await click('button[type="submit"]');
  expect(uploads).toBe(1);
  expect(sent).toEqual([{ channel: "zone", text: "caption", mentions: [] }]);
  expect(composer().value).toBe("");
  expect(container.querySelectorAll("form img")).toHaveLength(0);
});

test("a picked mention survives a rejected send and cannot tag someone in another channel", async () => {
  await render();
  await typeDraft("@An");
  const option = container.querySelector('[role="option"]');
  if (!option) throw new Error("Missing mention");
  await act(async () => {
    option.dispatchEvent(new window.MouseEvent("mousedown", { bubbles: true }));
  });
  acceptSend = false;
  await click('button[type="submit"]');
  expect(composer().value.trim()).toBe("@An");
  expect(container.textContent).toContain("Tin nhắn quá dài");
  acceptSend = true;
  await click('input[value="zone"]');
  expect(container.textContent).not.toContain("Tin nhắn quá dài");
  await typeDraft("@An");
  await click('button[type="submit"]');
  await click('input[value="space"]');
  await click('button[type="submit"]');
  expect(sent.map((message) => message.mentions)).toEqual([["an"], [], ["an"]]);
  expect(composer().value).toBe("");
});

test("direct drafts retain each recipient's own caption and images after closing the conversation", async () => {
  api.listDmMessages = async () => ({ items: [], nextCursor: null });
  api.listDmThreads = async () => ({ items: [], nextCursor: null });
  const images = () => container.querySelectorAll("form img").length;
  await render();
  await attachImage();
  await render("a", true, an);
  expect(images()).toBe(0);
  await typeDraft("first");
  await attachImage();
  await attachImage();
  expect(images()).toBe(2);
  await render();
  await render("a", true, mai);
  expect(composer().value).toBe("");
  expect(images()).toBe(0);
  await typeDraft("second");
  await attachImage();
  await render("b", true, an);
  expect(composer().value).toBe("first");
  expect(images()).toBe(2);
  await click('button[aria-label="Bỏ ảnh 1"]');
  expect(images()).toBe(1);
  await render("b", true, mai);
  expect(composer().value).toBe("second");
  expect(images()).toBe(1);
  await render();
  await click('input[value="space"]');
  expect(composer().value).toBe("");
  expect(images()).toBe(1);
});

function directMessage(sender: UserSummary, text: string): ChatMessageV2Dto {
  return {
    chatMessageId: text,
    text,
    sender,
    channel: "dm",
    spaceId: null,
    zoneId: null,
    toUserId: "me",
    fileIds: [],
    chatImageIds: [],
    mentions: [],
    mentionAll: false,
    createdAt: "2026-12-27T04:00:00Z",
  };
}

function button(label: string) {
  const match = Array.from(container.querySelectorAll("button")).find((item) => item.textContent === label);
  if (!match) throw new Error(`Missing button ${label}`);
  return match;
}

test("the DM list retries the failed page once and preserves already loaded threads", async () => {
  const calls: Parameters<typeof api.listDmThreads>[0][] = [];
  api.listDmThreads = async (options) => {
    calls.push(options);
    if (calls.length === 1 || calls.length === 3) throw new Error("offline");
    const user = options?.cursor ? mai : an;
    return {
      items: [{ withUser: user, lastMessage: directMessage(user, user.handle), unreadCount: 0 }],
      nextCursor: options?.cursor ? null : "next",
    };
  };
  await render();
  await click('input[value="direct"]');
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("Không tải được danh sách");
  expect(container.textContent).not.toContain("Chưa có hội thoại");
  const retry = button("Thử lại");
  await act(async () => {
    retry.click();
    retry.click();
  });
  await act(async () => button("Xem thêm").click());
  expect(container.textContent).toContain("An");
  expect(container.textContent).toContain("Không tải thêm được hội thoại");
  await act(async () => button("Thử lại").click());
  expect(calls).toEqual([
    { limit: 50 },
    { limit: 50 },
    { limit: 50, cursor: "next" },
    { limit: 50, cursor: "next" },
  ]);
  expect(container.textContent).toMatch(/An.*Mai/);
  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect(container.textContent).not.toContain("Thử lại");
});

test("a DM retries the same recipient and history cursor without hiding current messages", async () => {
  const calls: string[] = [];
  api.listDmMessages = async (userId, options) => {
    calls.push(`${userId}/${options?.cursor ?? "first"}`);
    if (calls.length === 1 || calls.length === 3) throw new Error("offline");
    return {
      items: [directMessage(an, options?.cursor ? "older message" : "current message")],
      nextCursor: options?.cursor ? null : "older",
    };
  };
  await render("a", true, an);
  expect(container.textContent).not.toContain("Chưa có tin nhắn");
  expect(container.textContent).toContain("Không tải được hội thoại");
  await act(async () => button("Thử lại").click());
  await act(async () => button("Tải thêm tin cũ").click());
  expect(container.textContent).toContain("current message");
  expect(container.textContent).toContain("Không tải thêm được tin nhắn");
  await act(async () => button("Thử lại").click());
  expect(calls).toEqual(["an/first", "an/first", "an/older", "an/older"]);
  expect(container.textContent).toContain("older message");
  expect(container.textContent).not.toContain("Thử lại");
  expect(container.querySelector('[role="alert"]')).toBeNull();
});

test("a pending DM retry cannot replace a different conversation or its pagination", async () => {
  let resolveRetry!: (result: Page) => void;
  const pending = new Promise<Page>((resolve) => {
    resolveRetry = resolve;
  });
  let attempts = 0;
  api.listDmMessages = async (userId) => {
    if (userId === mai.userId) return { items: [directMessage(mai, "new conversation")], nextCursor: null };
    if (++attempts === 1) throw new Error("offline");
    return pending;
  };
  await render("a", true, an);
  await act(async () => button("Thử lại").click());
  expect(container.textContent).toContain("Đang tải");
  expect(container.textContent).not.toContain("Thử lại");
  await render("a", true, mai);
  await act(async () => resolveRetry({ items: [directMessage(an, "stale message")], nextCursor: "stale" }));
  expect(container.textContent).toContain("new conversation");
  expect(container.textContent).not.toContain("stale message");
  expect(container.querySelector(older)).toBeNull();
});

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

const placeholder = () => container.querySelector("textarea")?.getAttribute("placeholder");

test("the composer says a quiet room is chat only, and only on the room channel", async () => {
  model.zones.set("a", { zoneId: "a", mode: "quiet" } as never);
  await render();
  await click('input[value="zone"]');
  expect(placeholder()).toBe("Phòng yên lặng: chỉ chat");
  await click('input[value="space"]');
  expect(placeholder()).toBe("Nhắn cả xóm");
});

test("messages from before you entered the room sit above a divider", async () => {
  const sent = (chatMessageId: string, t: number) => ({
    channel: "zone" as const,
    chatMessageId,
    text: chatMessageId,
    senderId: "sender",
    spaceId: "space",
    zoneId: "a",
    toUserId: null,
    t,
    mentions: [],
    mentionAll: false,
    fileIds: [],
    chatImageIds: [],
  });
  model.apply({ type: "chat:history", channel: "zone", zoneId: "a", chatMessages: [sent("earlier", 1)] }, 1);
  model.apply({ type: "chat:message", chatMessage: sent("later", 2) }, 2);
  await render();
  await click('input[value="zone"]');
  await act(async () => requests[1]?.resolve({ items: [], nextCursor: null }));
  expect(container.textContent).toMatch(/earlier.*Tin trước khi bạn vào.*later/);
});
