"use client";

import type { Member } from "@xom/protocol";
import { Button, Field, Icon, SegmentedControl } from "@xom/ui";
import { Send } from "lucide-react";
import { type SubmitEvent, useEffect, useRef, useState } from "react";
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

  function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    onSend(channel, t);
    setText("");
  }

  const rejected = model.lastRejected?.refType === "chat:send" ? model.lastRejected : null;

  return (
    <>
      <div className={styles.tabs}>
        <SegmentedControl
          label="Kênh chat"
          value={channel}
          onValueChange={(next) => setTab(next === "zone" ? "zone" : "space")}
          options={[
            { value: "zone", label: "Phòng", disabled: !zoneId },
            { value: "space", label: "Cả xóm" },
            { value: "direct", label: "Tin riêng", disabled: true },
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
        <Field
          label="Tin nhắn"
          hideLabel
          className={styles.field}
          value={text}
          maxLength={2000}
          placeholder={channel === "zone" ? `Nhắn tới ${zoneName ?? "phòng"}` : "Nhắn cả xóm"}
          onChange={(e) => setText(e.target.value)}
        />
        <Button
          type="submit"
          variant="accent"
          aria-label="Gửi"
          className={styles.send}
          disabled={!text.trim()}
        >
          <Icon icon={Send} />
        </Button>
      </form>
    </>
  );
}
