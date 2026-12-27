import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { ChatComposer } from "#src/app/s/[spaceId]/_components/chat/chat-composer.tsx";
import { ChatMessageList } from "#src/app/s/[spaceId]/_components/chat/chat-message-list.tsx";
import { DmConversation } from "#src/app/s/[spaceId]/_components/chat/dm-conversation.tsx";
import { useChatDraft } from "#src/hooks/use-chat-draft.ts";
import type { ChatListMessage } from "#src/lib/chat/chat-list-types.ts";

const noOp = () => {};

function message(count: number): ChatListMessage {
  return {
    id: "message-1",
    senderId: "user-1",
    senderName: "An",
    text: "Photos",
    sentAt: 1,
    fileIds: Array.from({ length: count }, (_, index) => `file-${index}`),
    chatImageIds: [],
  };
}

test("the composer accepts multiple selected images and can send an image without a caption", () => {
  function Composer() {
    const draft = useChatDraft("space");
    return (
      <ChatComposer
        draft={{ ...draft, files: [new File(["image"], "photo.png", { type: "image/png" })] }}
        attachmentsEnabled
        onSubmit={noOp}
        placeholder="Nhắn cả xóm"
      />
    );
  }
  const html = renderToStaticMarkup(<Composer />);
  expect(html).toContain('aria-label="Chọn ảnh"');
  expect(html).toContain('multiple=""');
  expect(html).toContain("data-ready");
  expect(html).not.toMatch(/aria-label="Gửi"[^>]*disabled/);
});

test("chat bubbles use one large image and a grid for five images", () => {
  const render = (item: ChatListMessage) =>
    renderToStaticMarkup(
      <ChatMessageList
        messages={[item]}
        selfUserId="user-2"
        canDeleteOthers={false}
        loading={false}
        emptyTitle="Chưa có tin nhắn"
        emptyHint="Hãy chào mọi người."
        onDelete={noOp}
        scrollKey="space"
      />,
    );
  expect(render(message(1))).toContain('data-count="1"');
  const fiveImageHtml = render(message(5));
  expect(fiveImageHtml).toContain('data-count="5"');
  expect(fiveImageHtml.match(/xom-skeleton/g)).toHaveLength(5);
  expect(fiveImageHtml).not.toContain("Đang tải ảnh");
  const css = readFileSync(
    new URL("../src/app/s/[spaceId]/_components/chat/chat-message-list.module.css", import.meta.url),
    "utf8",
  );
  expect(css).toContain('.imageGrid[data-count="1"]');
  expect(css).toContain('.imageGrid[data-count="5"]');
});

test("DM conversations show the multi-image upload control", () => {
  function Conversation() {
    const draft = useChatDraft("dm");
    return (
      <DmConversation
        user={{ userId: "user-2", handle: "minh", displayName: "Minh", photoKey: null }}
        selfUserId="user-1"
        messages={[]}
        page={{ status: "ready", cursor: null }}
        error={null}
        draft={draft}
        onSend={noOp}
        onUploading={noOp}
        onDelete={noOp}
      />
    );
  }
  const html = renderToStaticMarkup(<Conversation />);
  expect(html).toContain('aria-label="Chọn ảnh"');
  expect(html).toContain('multiple=""');
});
