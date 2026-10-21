"use client";

import type { Member } from "@xom/protocol";
import { type SubmitEvent, useEffect, useRef, useState } from "react";
import { formatChatError } from "#src/lib/world/chat-error.ts";
import type { WorldModel } from "#src/lib/world/model.ts";

/** Khung chat với hai tab: "Cả xóm" và phòng đang đứng (chỉ bật khi ở trong phòng). Hiện các `chat:message` trong {@link WorldModel}; gửi bằng `chat:send`, hiện lỗi nếu bị `message:rejected`. */
export function ChatPanel({
  model,
  members,
  onSend,
  zoneName,
}: {
  model: WorldModel;
  members: Member[];
  onSend: (channel: "space" | "zone", text: string) => void;
  zoneName: string | undefined;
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

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll when the visible list grows
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [shown.length, channel]);

  function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    onSend(channel, t);
    setText("");
  }

  const rejected = model.lastRejected?.refType === "chat:send" ? model.lastRejected : null;

  return (
    <div className="panel grow">
      <div className="tabs" role="tablist">
        <button type="button" role="tab" aria-selected={channel === "space"} onClick={() => setTab("space")}>
          Cả xóm
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={channel === "zone"}
          disabled={!zoneId}
          onClick={() => setTab("zone")}
        >
          {zoneName ?? "Phòng"}
        </button>
      </div>
      <div className="messages" data-testid="messages">
        {shown.length === 0 ? <p className="muted">Chưa có tin nhắn.</p> : null}
        {shown.map((c) => (
          <p key={c.chatMessageId}>
            <strong>{names.get(c.senderId) ?? "Ai đó"}</strong>: {c.text}
          </p>
        ))}
        <div ref={endRef} />
      </div>
      {rejected ? <p className="error">{formatChatError(rejected)}</p> : null}
      <form className="row" onSubmit={submit}>
        <input
          type="text"
          value={text}
          maxLength={2000}
          placeholder={channel === "zone" ? "Nhắn trong phòng" : "Nhắn cả xóm"}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="btn primary" disabled={!text.trim()}>
          Gửi
        </button>
      </form>
    </div>
  );
}
