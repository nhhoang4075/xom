"use client";

import type { ChatMessageDto, DmThread, UserSummary } from "@xom/protocol";
import { useEffect, useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import { DmConversation } from "./chat/dm-conversation.tsx";
import { DmThreadList } from "./chat/dm-thread-list.tsx";

const PAGE_SIZE = 50;

export function DmHistoryView({ selfUserId, visible }: { selfUserId: string; visible: boolean }) {
  const [threads, setThreads] = useState<DmThread[]>([]);
  const [threadsCursor, setThreadsCursor] = useState<string | null>(null);
  const [selectedUser, setSelectedUser] = useState<UserSummary | null>(null);
  const [messages, setMessages] = useState<ChatMessageDto[]>([]);
  const [messagesCursor, setMessagesCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  useEffect(() => {
    if (!visible || selectedUser) return;
    setLoading(true);
    setError(null);
    api
      .listDmThreads({ limit: PAGE_SIZE })
      .then((res) => {
        setThreads(res.items);
        setThreadsCursor(res.nextCursor);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được danh sách tin nhắn."))
      .finally(() => setLoading(false));
  }, [visible, selectedUser]);

  async function openThread(user: UserSummary) {
    setSelectedUser(user);
    setMessages([]);
    setMessagesCursor(null);
    setLoading(true);
    setError(null);
    try {
      const res = await api.listDmMessages(user.userId, { limit: PAGE_SIZE });
      setMessages([...res.items].reverse());
      setMessagesCursor(res.nextCursor);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được hội thoại.");
    } finally {
      setLoading(false);
    }
  }

  async function loadOlderMessages() {
    if (!selectedUser || !messagesCursor || loading) return;
    setLoading(true);
    try {
      const res = await api.listDmMessages(selectedUser.userId, {
        cursor: messagesCursor,
        limit: PAGE_SIZE,
      });
      setMessages((prev) => [...[...res.items].reverse(), ...prev]);
      setMessagesCursor(res.nextCursor);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải thêm được tin nhắn.");
    } finally {
      setLoading(false);
    }
  }

  async function loadMoreThreads() {
    if (!threadsCursor || loading) return;
    setLoading(true);
    try {
      const res = await api.listDmThreads({ cursor: threadsCursor, limit: PAGE_SIZE });
      setThreads((prev) => [...prev, ...res.items]);
      setThreadsCursor(res.nextCursor);
    } finally {
      setLoading(false);
    }
  }

  async function removeMessage(chatMessageId: string) {
    try {
      await api.deleteChatMessage(chatMessageId);
      setMessages((prev) => prev.filter((m) => m.chatMessageId !== chatMessageId));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không xoá được tin nhắn.");
    }
  }

  if (selectedUser) {
    return (
      <DmConversation
        user={selectedUser}
        selfUserId={selfUserId}
        messages={messages.map((m) => ({
          id: m.chatMessageId,
          senderId: m.sender.userId,
          senderName: m.sender.displayName,
          senderPhotoKey: m.sender.photoKey,
          text: m.text,
          sentAt: Date.parse(m.createdAt),
        }))}
        loading={loading}
        error={error}
        text={draft}
        onTextChange={setDraft}
        onBack={() => {
          setSelectedUser(null);
          setMessages([]);
          setDraft("");
        }}
        onDelete={(id) => void removeMessage(id)}
        loadOlder={messagesCursor ? () => void loadOlderMessages() : undefined}
      />
    );
  }

  return (
    <DmThreadList
      threads={threads}
      loading={loading}
      error={error}
      hasMore={threadsCursor !== null}
      onOpen={(thread) => void openThread(thread.withUser)}
      onLoadMore={() => void loadMoreThreads()}
    />
  );
}
