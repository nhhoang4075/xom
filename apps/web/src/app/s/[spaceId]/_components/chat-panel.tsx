"use client";

import type { Member } from "@xom/protocol";
import { Button, Field } from "@xom/ui";
import { type SubmitEvent, useEffect, useRef, useState } from "react";
import { formatChatError } from "#src/lib/world/chat-error.ts";
import type { WorldModel } from "#src/lib/world/model.ts";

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
      <div className="hud-segmented" role="tablist">
        <button type="button" role="tab" aria-selected={channel === "space"} onClick={() => setTab("space")}>
          Cả xóm
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={channel === "zone"}
          disabled={!zoneId}
          title={zoneName}
          onClick={() => setTab("zone")}
        >
          {zoneName ?? "Phòng"}
        </button>
      </div>
      <div className="hud-messages" data-testid="messages">
        {shown.length === 0 ? <p className="hud-message hud-muted">Chưa có tin nhắn.</p> : null}
        {shown.map((c) => (
          <p className="hud-message" key={c.chatMessageId}>
            <strong className="hud-message-author">{names.get(c.senderId) ?? "Ai đó"}</strong>: {c.text}
          </p>
        ))}
        <div ref={endRef} />
      </div>
      {rejected ? <p className="hud-chat-error">{formatChatError(rejected)}</p> : null}
      <form className="hud-chat-form" onSubmit={submit}>
        <Field
          label="Tin nhắn"
          hideLabel
          value={text}
          maxLength={2000}
          placeholder={channel === "zone" ? "Nhắn trong phòng" : "Nhắn cả xóm"}
          onChange={(e) => setText(e.target.value)}
        />
        <Button type="submit" variant="primary" shape="pill" disabled={!text.trim()}>
          Gửi
        </Button>
      </form>
    </>
  );
}
