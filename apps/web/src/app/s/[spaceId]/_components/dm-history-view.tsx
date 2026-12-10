"use client";

import type { ChatMessageDto, DmThread, UserSummary } from "@xom/protocol";
import { Button, Icon } from "@xom/ui";
import { ArrowLeft, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import styles from "./chat-panel.module.css";

const PAGE_SIZE = 50;

export function DmHistoryView({ selfUserId, visible }: { selfUserId: string; visible: boolean }) {
  const [threads, setThreads] = useState<DmThread[]>([]);
  const [threadsCursor, setThreadsCursor] = useState<string | null>(null);
  const [selectedUser, setSelectedUser] = useState<UserSummary | null>(null);
  const [messages, setMessages] = useState<ChatMessageDto[]>([]);
  const [messagesCursor, setMessagesCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      <>
        <div className={styles.dmHeader}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setSelectedUser(null);
              setMessages([]);
            }}
          >
            <Icon icon={ArrowLeft} size={16} />
            Hội thoại
          </Button>
          <span className={styles.dmName}>{selectedUser.displayName}</span>
        </div>
        <div className={styles.messages}>
          {messagesCursor ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={loading}
              onClick={() => void loadOlderMessages()}
            >
              {loading ? "Đang tải…" : "Tải thêm tin cũ"}
            </Button>
          ) : null}
          {!loading && messages.length === 0 ? <p className={styles.empty}>Chưa có tin nhắn.</p> : null}
          {messages.map((m) => {
            const mine = m.sender.userId === selfUserId;
            return (
              <div className={styles.message} data-mine={mine || undefined} key={m.chatMessageId}>
                {mine ? null : <span className={styles.author}>{m.sender.displayName}</span>}
                <div className={styles.bubbleRow}>
                  <p className={styles.bubble}>{m.text}</p>
                  {mine ? (
                    <button
                      type="button"
                      className={styles.deleteBtn}
                      aria-label="Xoá tin nhắn"
                      onClick={() => void removeMessage(m.chatMessageId)}
                    >
                      <Icon icon={Trash2} size={16} />
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
        {error ? <p className={styles.error}>{error}</p> : null}
        <p className={styles.dmNote}>Gửi và nhận tin trực tiếp realtime sẽ mở sau khi world sẵn sàng.</p>
      </>
    );
  }

  return (
    <>
      <div className={styles.messages}>
        {error ? <p className={styles.error}>{error}</p> : null}
        {loading && threads.length === 0 ? <p className={styles.empty}>Đang tải…</p> : null}
        {!loading && threads.length === 0 ? (
          <p className={styles.empty}>Chưa có hội thoại trực tiếp nào.</p>
        ) : null}
        {threads.map((t) => (
          <button
            key={t.withUser.userId}
            type="button"
            className={styles.threadBtn}
            onClick={() => void openThread(t.withUser)}
          >
            <span className={styles.threadName}>{t.withUser.displayName}</span>
            <span className={styles.threadPreview}>{t.lastMessage.text}</span>
          </button>
        ))}
        {threadsCursor ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={loading}
            onClick={() => void loadMoreThreads()}
          >
            {loading ? "Đang tải…" : "Xem thêm"}
          </Button>
        ) : null}
      </div>
      <p className={styles.dmNote}>Gửi và nhận tin trực tiếp realtime sẽ mở sau khi world sẵn sàng.</p>
    </>
  );
}
