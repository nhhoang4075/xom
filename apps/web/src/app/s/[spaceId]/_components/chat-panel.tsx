"use client";

import type { ChatMessageDto, Member, Space } from "@xom/protocol";
import { Button, Icon, SegmentedControl } from "@xom/ui";
import { CornerDownLeft, Trash2 } from "lucide-react";
import { type KeyboardEvent, type SubmitEvent, useEffect, useRef, useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import { formatChatError } from "#src/lib/world/chat-error.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
import styles from "./chat-panel.module.css";
import { DmHistoryView } from "./dm-history-view.tsx";

const PAGE_SIZE = 50;

export function ChatPanel({
  spaceId,
  myRole,
  model,
  members,
  onSend,
  zoneName,
  visible,
}: {
  spaceId: string;
  myRole: Space["myRole"];
  model: WorldModel;
  members: Member[];
  onSend: (channel: "space" | "zone", text: string) => void;
  zoneName: string | undefined;
  visible: boolean;
}) {
  const [tab, setTab] = useState<"space" | "zone" | "direct">("space");
  const [text, setText] = useState("");
  const [history, setHistory] = useState<ChatMessageDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [deletedIds, setDeletedIds] = useState<Set<string>>(() => new Set());
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const zoneId = model.selfZoneId;
  const channel: "space" | "zone" | "direct" =
    tab === "direct" ? "direct" : tab === "zone" && zoneId ? "zone" : "space";

  const names = new Map(members.map((m) => [m.user.userId, m.user.displayName]));
  for (const a of model.avatars.values()) names.set(a.userId, a.displayName);

  useEffect(() => {
    if (!visible || channel === "direct" || !spaceId) return;
    let active = true;
    setLoadingHistory(true);
    setHistoryError(null);
    api
      .listSpaceChat(spaceId, {
        channel,
        ...(channel === "zone" && zoneId ? { zoneId } : {}),
        limit: PAGE_SIZE,
      })
      .then((res) => {
        if (!active) return;
        setHistory([...res.items].reverse());
        setNextCursor(res.nextCursor);
      })
      .catch((e) => {
        if (!active) return;
        setHistoryError(e instanceof Error ? e.message : "Không tải được lịch sử chat.");
      })
      .finally(() => {
        if (active) setLoadingHistory(false);
      });
    return () => {
      active = false;
    };
  }, [visible, spaceId, channel, zoneId]);

  const liveShown = model.chat.filter((c) =>
    channel === "zone" ? c.channel === "zone" && c.zoneId === zoneId : c.channel === "space",
  );
  const seen = new Set<string>();
  const combined: { chatMessageId: string; senderId: string; senderName: string; text: string }[] = [];
  for (const item of history) {
    if (deletedIds.has(item.chatMessageId) || seen.has(item.chatMessageId)) continue;
    seen.add(item.chatMessageId);
    combined.push({
      chatMessageId: item.chatMessageId,
      senderId: item.sender.userId,
      senderName: item.sender.displayName,
      text: item.text,
    });
  }
  for (const c of liveShown) {
    if (deletedIds.has(c.chatMessageId) || seen.has(c.chatMessageId)) continue;
    seen.add(c.chatMessageId);
    combined.push({
      chatMessageId: c.chatMessageId,
      senderId: c.senderId,
      senderName: names.get(c.senderId) ?? "Ai đó",
      text: c.text,
    });
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll when the visible list grows or the panel opens
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [combined.length, channel, visible]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: resize the composer when the text changes
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${input.scrollHeight}px`;
  }, [text]);

  async function loadOlder() {
    if (!nextCursor || loadingHistory || channel === "direct") return;
    setLoadingHistory(true);
    try {
      const res = await api.listSpaceChat(spaceId, {
        channel,
        ...(channel === "zone" && zoneId ? { zoneId } : {}),
        cursor: nextCursor,
        limit: PAGE_SIZE,
      });
      setHistory((prev) => [...[...res.items].reverse(), ...prev]);
      setNextCursor(res.nextCursor);
    } catch (e) {
      setHistoryError(e instanceof Error ? e.message : "Không tải thêm được lịch sử.");
    } finally {
      setLoadingHistory(false);
    }
  }

  async function removeMessage(chatMessageId: string) {
    try {
      await api.deleteChatMessage(chatMessageId);
      setDeletedIds((prev) => new Set(prev).add(chatMessageId));
    } catch (e) {
      setHistoryError(e instanceof Error ? e.message : "Không xoá được tin nhắn.");
    }
  }

  function send() {
    if (channel === "direct") return;
    const t = text.trim();
    if (!t) return;
    onSend(channel, t);
    setText("");
  }

  function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    send();
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    send();
  }

  const rejected = model.lastRejected?.refType === "chat:send" ? model.lastRejected : null;
  const canDeleteOthers = myRole === "owner" || myRole === "admin";

  return (
    <>
      <div className={styles.tabs}>
        <SegmentedControl
          className={styles.segmented}
          label="Kênh chat"
          value={channel}
          onValueChange={(next) => setTab(next === "direct" ? "direct" : next === "zone" ? "zone" : "space")}
          options={[
            { value: "zone", label: "Phòng", disabled: !zoneId },
            { value: "space", label: "Xóm" },
            { value: "direct", label: "Trực tiếp" },
          ]}
        />
      </div>
      {channel === "direct" ? (
        <DmHistoryView selfUserId={model.selfUserId} visible={visible && channel === "direct"} />
      ) : (
        <>
          <div className={styles.messages} data-testid="messages">
            {nextCursor ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={loadingHistory}
                onClick={() => void loadOlder()}
              >
                {loadingHistory ? "Đang tải…" : "Tải thêm tin cũ"}
              </Button>
            ) : null}
            {!loadingHistory && combined.length === 0 ? (
              <p className={styles.empty}>Chưa có tin nhắn.</p>
            ) : null}
            {combined.map((c) => {
              const mine = c.senderId === model.selfUserId;
              return (
                <div className={styles.message} data-mine={mine || undefined} key={c.chatMessageId}>
                  {mine ? null : <span className={styles.author}>{c.senderName}</span>}
                  <div className={styles.bubbleRow}>
                    <p className={styles.bubble}>{c.text}</p>
                    {mine || canDeleteOthers ? (
                      <button
                        type="button"
                        className={styles.deleteBtn}
                        aria-label="Xoá tin nhắn"
                        onClick={() => void removeMessage(c.chatMessageId)}
                      >
                        <Icon icon={Trash2} size={16} />
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
            <div ref={endRef} />
          </div>
          {historyError ? <p className={styles.error}>{historyError}</p> : null}
          {rejected ? <p className={styles.error}>{formatChatError(rejected)}</p> : null}
          <form className={styles.form} onSubmit={submit}>
            <textarea
              ref={inputRef}
              className={styles.input}
              aria-label="Tin nhắn"
              rows={1}
              value={text}
              maxLength={2000}
              placeholder={channel === "zone" ? `Nhắn tới ${zoneName ?? "phòng"}` : "Nhắn cả xóm"}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={onKeyDown}
            />
            {text.trim() ? (
              <Button
                type="submit"
                variant="icon"
                size="sm"
                aria-label="Gửi"
                tooltip="Gửi"
                shortcut="Enter"
                className={styles.send}
              >
                <Icon icon={CornerDownLeft} />
              </Button>
            ) : null}
          </form>
        </>
      )}
    </>
  );
}
