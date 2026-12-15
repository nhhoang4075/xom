import { describe, expect, test } from "bun:test";
import { dmPreviewText } from "#src/app/s/[spaceId]/_components/chat/dm-thread-list.tsx";
import { countUnreadChatMessage } from "#src/app/s/[spaceId]/_components/hud/side-panel-state.ts";
import {
  type DmThreadEntry,
  DmThreadStore,
  mergeDmMessages,
  reconcileDmMessage,
} from "#src/lib/world/dm-thread-store.ts";

const entry = (overrides: Partial<DmThreadEntry> = {}): DmThreadEntry => ({
  chatMessageId: "chat-1",
  clientMsgId: null,
  senderId: "user-a",
  senderName: "A",
  text: "Hello",
  chatImageIds: [],
  createdAt: 100,
  status: "sent",
  ...overrides,
});

describe("DM thread logic", () => {
  test("merges history and realtime messages without duplicate chatMessageIds", () => {
    const messages = mergeDmMessages(
      [entry()],
      [entry({ senderName: null }), entry({ chatMessageId: "chat-2" })],
    );

    expect(messages.map((message) => message.chatMessageId)).toEqual(["chat-1", "chat-2"]);
    expect(messages[0]?.senderName).toBe("A");
  });

  test("reconciles an optimistic message by clientMsgId and the acknowledged chatMessageId", () => {
    const pending = entry({ chatMessageId: null, clientMsgId: "client-1", status: "sending" });
    const realtime = entry({ chatMessageId: "chat-1", senderName: null });
    const messages = reconcileDmMessage([pending, realtime], "client-1", "chat-1");

    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      chatMessageId: "chat-1",
      clientMsgId: "client-1",
      status: "sent",
    });
  });

  test("stores realtime DMs by thread and reconciles the ack with the live message", () => {
    const store = new DmThreadStore();
    store.setSelfUserId("user-a");
    store.addPending("user-b", "client-1", "Hello", "A", 100);
    store.receive({
      chatMessageId: "chat-1",
      channel: "dm",
      spaceId: null,
      zoneId: null,
      senderId: "user-a",
      toUserId: "user-b",
      text: "Hello",
      fileIds: [],
      chatImageIds: [],
      mentions: [],
      mentionAll: false,
      t: 101,
    });
    store.acknowledge("client-1", "chat-1");

    expect(store.getMessages("user-b")).toHaveLength(1);
    expect(store.getMessages("user-b")[0]).toMatchObject({
      chatMessageId: "chat-1",
      clientMsgId: "client-1",
      status: "sent",
    });
  });

  test("settles ack waiters and preserves rejected messages for retry", async () => {
    const store = new DmThreadStore();
    store.setSelfUserId("user-a");
    store.addPending("user-b", "client-1", "Hello", "A", 100);
    const acknowledged = store.waitForAcknowledgement("client-1");
    store.acknowledge("client-1", "chat-1");
    await acknowledged;

    store.addPending("user-b", "client-2", "Blocked", "A", 101);
    const rejected = store.waitForAcknowledgement("client-2");
    const rejection = rejected.then(
      () => null,
      (reason: Error) => reason.message,
    );
    store.reject("client-2", "forbidden");
    expect(await rejection).toBe("forbidden");

    expect(store.getMessages("user-b").at(-1)).toMatchObject({
      clientMsgId: "client-2",
      text: "Blocked",
      status: "failed",
      errorCode: "forbidden",
    });
  });

  test("increments unread chat count only for other people while Chat is closed", () => {
    const count = countUnreadChatMessage(0, false, "user-b", "user-a");
    const afterOwnMessage = countUnreadChatMessage(count, false, "user-a", "user-a");
    const whileOpen = countUnreadChatMessage(afterOwnMessage, true, "user-c", "user-a");

    expect(count).toBe(1);
    expect(afterOwnMessage).toBe(1);
    expect(whileOpen).toBe(1);
  });
});

describe("DM unread and previews", () => {
  const dm = (id: string, senderId: string, toUserId: string) =>
    ({
      type: "chat:message",
      chatMessage: {
        channel: "dm",
        chatMessageId: id,
        senderId,
        toUserId,
        text: "hi",
        chatImageIds: [],
        t: 1,
      },
    }) as unknown as Extract<import("@xom/protocol").ServerMessage, { type: "chat:message" }>;

  test("counts a message from someone else until that conversation is opened", () => {
    const store = new DmThreadStore();
    store.setSelfUserId("me");
    expect(store.receive(dm("m1", "bao", "me").chatMessage as never)).toBe("bao");
    expect(store.receive(dm("m2", "bao", "me").chatMessage as never)).toBe("bao");
    expect(store.receive(dm("m3", "me", "bao").chatMessage as never)).toBeNull();
    expect(store.getUnread().get("bao")).toBe(2);
    store.setViewing("bao");
    expect(store.getUnread().has("bao")).toBe(false);
    expect(store.receive(dm("m4", "bao", "me").chatMessage as never)).toBeNull();
    store.setViewing(null);
    expect(store.getUnread().size).toBe(0);
  });

  test("an image-only last message shows how many photos were sent", () => {
    const thread = (senderId: string, text: string, images: number) =>
      ({
        withUser: { userId: "bao" },
        lastMessage: { sender: { userId: senderId }, text, chatImageIds: Array(images).fill("i") },
        unreadCount: 0,
      }) as never;
    expect(dmPreviewText(thread("bao", "", 2))).toBe("Đã gửi 2 ảnh");
    expect(dmPreviewText(thread("me", "", 1))).toBe("Bạn đã gửi 1 ảnh");
    expect(dmPreviewText(thread("bao", "xin chào", 1))).toBe("xin chào");
  });
});
