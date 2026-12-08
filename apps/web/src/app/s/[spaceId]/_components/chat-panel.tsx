"use client";

import type { Member } from "@xom/protocol";
import { Button, Icon, SegmentedControl } from "@xom/ui";
import { CornerDownLeft } from "lucide-react";
import { type KeyboardEvent, type SubmitEvent, useEffect, useRef, useState } from "react";
import { formatChatError } from "#src/lib/world/chat-error.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
import styles from "./chat-panel.module.css";

export function ChatPanel({
  model,
  members,
  onSend,
  zoneName,
  visible,
}: {
  model: WorldModel;
  members: Member[];
  onSend: (channel: "space" | "zone", text: string) => void;
  zoneName: string | undefined;
  visible: boolean;
}) {
  const [tab, setTab] = useState<"space" | "zone">("space");
  const [text, setText] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const zoneId = model.selfZoneId;
  const channel = tab === "zone" && zoneId ? "zone" : "space";

  const names = new Map(members.map((m) => [m.user.userId, m.user.displayName]));
  for (const a of model.avatars.values()) names.set(a.userId, a.displayName);

  const shown = model.chat.filter((c) =>
    channel === "zone" ? c.channel === "zone" && c.zoneId === zoneId : c.channel === "space",
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll when the visible list grows or the panel opens
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [shown.length, channel, visible]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: resize the composer when the text changes
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${input.scrollHeight}px`;
  }, [text]);

  function send() {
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

  return (
    <>
      <div className={styles.tabs}>
        <SegmentedControl
          className={styles.segmented}
          label="Kênh chat"
          value={channel}
          onValueChange={(next) => setTab(next === "zone" ? "zone" : "space")}
          options={[
            { value: "zone", label: "Phòng", disabled: !zoneId },
            { value: "space", label: "Xóm" },
            { value: "direct", label: "Trực tiếp", disabled: true },
          ]}
        />
      </div>
      <div className={styles.messages} data-testid="messages">
        {shown.length === 0 ? <p className={styles.empty}>Chưa có tin nhắn.</p> : null}
        {shown.map((c) => {
          const mine = c.senderId === model.selfUserId;
          return (
            <div className={styles.message} data-mine={mine || undefined} key={c.chatMessageId}>
              {mine ? null : <span className={styles.author}>{names.get(c.senderId) ?? "Ai đó"}</span>}
              <p className={styles.bubble}>{c.text}</p>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>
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
  );
}
