"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { type SubmitEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRequireMe } from "#src/components/auth.tsx";
import { MapCanvas } from "#src/components/map-canvas.tsx";
import { api, type MemberDto, type SpaceDto } from "#src/lib/api.ts";
import { InputRepeater, moveKey } from "#src/lib/input.ts";
import { type ConnStatus, WorldClient } from "#src/lib/world-client.ts";
import { WorldModel } from "#src/lib/world-model.ts";

/** Chữ hiển thị trên thanh đầu cho từng {@link ConnStatus}. */
const STATUS_TEXT: Record<ConnStatus, string> = {
  connecting: "Đang kết nối…",
  open: "",
  reconnecting: "Mất kết nối, đang nối lại…",
  closed: "Đã ngắt kết nối.",
};

/**
 * Màn hình trong xóm `/s/<spaceId>` (S10, spec/11): bản đồ ({@link MapCanvas}), HUD khoá phòng / xin vào, danh sách thành viên và chat.
 * REST: `GET /spaces/:id`, `GET /spaces/:id/members`. Realtime qua {@link WorldClient}: nhận `space:snapshot`, `avatars:delta`, `zone:*`, `chat:*` vào {@link WorldModel}; gửi `avatar:move` (phím WASD/mũi tên), `chat:send`, `zone:lock`/`unlock`, `zone:knock`/`cancel_knock`/`answer`.
 */
export default function SpacePage() {
  const { spaceId } = useParams<{ spaceId: string }>();
  const me = useRequireMe();
  const model = useMemo(() => new WorldModel(), []);
  const clientRef = useRef<WorldClient | null>(null);
  const [, setRev] = useState(0);
  const [status, setStatus] = useState<ConnStatus>("connecting");
  const [statusDetail, setStatusDetail] = useState<string | undefined>();
  const [space, setSpace] = useState<SpaceDto | null>(null);
  const [members, setMembers] = useState<MemberDto[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const rerender = useCallback(() => setRev((n) => n + 1), []);

  // space info + member list
  useEffect(() => {
    if (!me) return;
    api
      .space(spaceId)
      .then(setSpace)
      .catch(() => setLoadError("Không mở được xóm này."));
    api
      .members(spaceId)
      .then((r) => setMembers(r.items))
      .catch(() => {});
  }, [me, spaceId]);

  // realtime connection
  useEffect(() => {
    if (!me) return;
    const client = new WorldClient(spaceId, {
      onMessage: (msg) => {
        const change = model.apply(msg, performance.now());
        if (change === "state") {
          rerender();
          // someone new may have joined the xóm since we loaded the member list
          if (msg.type === "avatar:joined" || msg.type === "space:snapshot")
            api
              .members(spaceId)
              .then((r) => setMembers(r.items))
              .catch(() => {});
        }
      },
      onStatus: (s, detail) => {
        setStatus(s);
        setStatusDetail(detail);
      },
    });
    clientRef.current = client;
    client.start();
    if (process.env.NODE_ENV !== "production") {
      (window as unknown as { __xom?: unknown }).__xom = { model, client };
    }
    return () => {
      client.stop();
      clientRef.current = null;
    };
  }, [me, spaceId, model, rerender]);

  // keyboard → movement intents
  useEffect(() => {
    const repeater = new InputRepeater(({ dx, dy }) => clientRef.current?.move(dx, dy));
    const typing = (e: KeyboardEvent) => {
      const t = e.target;
      return t instanceof HTMLElement && (t.tagName === "INPUT" || t.tagName === "TEXTAREA");
    };
    const down = (e: KeyboardEvent) => {
      const k = moveKey(e.key);
      if (!k || typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      if (!e.repeat) repeater.press(k, performance.now());
    };
    const up = (e: KeyboardEvent) => {
      const k = moveKey(e.key);
      if (k) repeater.release(k, performance.now());
    };
    const stop = () => repeater.releaseAll(performance.now());
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", stop);
    document.addEventListener("visibilitychange", stop);
    const timer = setInterval(() => repeater.tick(performance.now()), 50);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", stop);
      document.removeEventListener("visibilitychange", stop);
      clearInterval(timer);
    };
  }, []);

  // 1 Hz tick so timed prompts (blocked hint, knock expiry) disappear by themselves
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  if (!me) return <main className="center">Đang tải…</main>;
  if (loadError)
    return (
      <main className="center">
        <div className="card narrow stack">
          <p className="error">{loadError}</p>
          <Link href="/">Về trang chính</Link>
        </div>
      </main>
    );

  const zoneId = model.selfZoneId;
  const zone = zoneId ? model.zones.get(zoneId) : undefined;
  const blocked = model.blocked && performance.now() - model.blocked.at < 4000 ? model.blocked : null;
  const blockedZone = blocked ? model.zones.get(blocked.zoneId) : undefined;
  const knocksForMe = model.knocks.filter((k) => k.zoneId === zoneId && k.expiresAt > now - 1000);
  const myKnock = model.myKnock;
  const myKnockZone = myKnock ? model.zones.get(myKnock.zoneId) : undefined;

  return (
    <div className="space">
      <header>
        <Link href="/">Xóm</Link>
        <strong>{space?.name ?? "…"}</strong>
        {STATUS_TEXT[status] ? <span className="muted">{STATUS_TEXT[status]}</span> : null}
        {status === "closed" && statusDetail ? (
          <span className="error">
            {statusDetail === "forbidden" ? "Bạn không phải thành viên của xóm này." : "Không vào được xóm."}
          </span>
        ) : null}
      </header>

      <div className="stage">
        <MapCanvas model={model} />
        <div className="hud" aria-live="polite">
          {zone ? (
            <>
              <span>
                Bạn đang ở <strong>{zone.name}</strong>
                {zone.locked ? " (đã khoá)" : ""}
              </span>
              {zone.locked ? (
                <button type="button" className="btn" onClick={() => clientRef.current?.unlockZone()}>
                  Mở khoá phòng
                </button>
              ) : (
                <button type="button" className="btn" onClick={() => clientRef.current?.lockZone()}>
                  Khoá phòng
                </button>
              )}
            </>
          ) : (
            <span className="muted">Dùng phím W A S D hoặc mũi tên để đi</span>
          )}
        </div>
        <div style={{ position: "absolute", left: 12, bottom: 12, display: "grid", gap: 8, maxWidth: 360 }}>
          {blocked && !zone ? (
            <div className="hud" style={{ position: "static", transform: "none" }}>
              {blocked.canKnock ? (
                <>
                  <span>{blockedZone?.name ?? "Phòng này"} đang khoá.</span>
                  <button
                    type="button"
                    className="btn accent"
                    onClick={() => clientRef.current?.knock(blocked.zoneId)}
                  >
                    Xin vào
                  </button>
                </>
              ) : (
                <span>
                  {blockedZone?.name ?? "Phòng này"}{" "}
                  {myKnock?.status === "pending" ? "— đang chờ trả lời" : "không vào được lúc này."}
                </span>
              )}
            </div>
          ) : null}
          {myKnock?.status === "pending" ? (
            <div className="hud" style={{ position: "static", transform: "none" }}>
              <span>Đang chờ vào {myKnockZone?.name ?? "phòng"}…</span>
              <button
                type="button"
                className="btn"
                onClick={() => clientRef.current?.cancelKnock(myKnock.zoneId)}
              >
                Huỷ
              </button>
            </div>
          ) : null}
          {myKnock && myKnock.status !== "pending" && !zone ? (
            <div className="hud" style={{ position: "static", transform: "none" }}>
              <span>
                {myKnock.status === "accepted"
                  ? "Đã được cho vào. Hãy bước vào phòng."
                  : myKnock.status === "declined"
                    ? "Yêu cầu vào phòng bị từ chối."
                    : myKnock.status === "expired"
                      ? "Yêu cầu vào phòng đã hết hạn."
                      : "Đã huỷ yêu cầu vào phòng."}
              </span>
            </div>
          ) : null}
          {knocksForMe.map((k) => (
            <div
              key={`${k.zoneId}:${k.userId}`}
              className="hud"
              style={{ position: "static", transform: "none" }}
            >
              <span>{k.displayName} muốn vào</span>
              <button
                type="button"
                className="btn accent"
                onClick={() => clientRef.current?.answerKnock(k.userId, true)}
              >
                Cho vào
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => clientRef.current?.answerKnock(k.userId, false)}
              >
                Từ chối
              </button>
            </div>
          ))}
        </div>
      </div>

      <aside>
        <MemberPanel spaceId={spaceId} model={model} members={members} />
        <ChatPanel
          model={model}
          members={members}
          onSend={(ch, text) => clientRef.current?.chat(ch, text)}
          zoneName={zone?.name}
        />
      </aside>
    </div>
  );
}

/** Khung danh sách thành viên: người đang online (có avatar) xếp trước và hiện phòng đang đứng; nút "Tạo lời mời" gọi `POST /spaces/:id/invites` và hiện link. */
function MemberPanel({
  spaceId,
  model,
  members,
}: {
  spaceId: string;
  model: WorldModel;
  members: MemberDto[];
}) {
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const online = new Map([...model.avatars.values()].map((a) => [a.userId, a]));
  const rows = members
    .map((m) => ({ m, a: online.get(m.user.userId) }))
    .sort(
      (x, y) =>
        Number(!!y.a) - Number(!!x.a) || x.m.user.displayName.localeCompare(y.m.user.displayName, "vi"),
    );

  async function invite() {
    setError(null);
    try {
      setInviteUrl((await api.createInvite(spaceId)).url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tạo được lời mời.");
    }
  }

  return (
    <div className="panel">
      <h2>
        Thành viên ({online.size} đang online / {members.length})
      </h2>
      <ul className="members" data-testid="members">
        {rows.map(({ m, a }) => (
          <li key={m.user.userId}>
            <span className={`dot ${a ? a.presence : ""}`} />
            <span>{m.user.displayName}</span>
            {a?.zoneId ? <span className="muted">· {model.zones.get(a.zoneId)?.name}</span> : null}
          </li>
        ))}
      </ul>
      <div className="stack" style={{ marginTop: 8 }}>
        <button type="button" className="btn" onClick={invite}>
          Tạo lời mời
        </button>
        {inviteUrl ? (
          <input type="text" readOnly value={inviteUrl} onFocus={(e) => e.currentTarget.select()} />
        ) : null}
        {error ? <p className="error">{error}</p> : null}
      </div>
    </div>
  );
}

/** Khung chat với hai tab: "Cả xóm" và phòng đang đứng (chỉ bật khi ở trong phòng). Hiện các `chat:message` trong {@link WorldModel}; gửi bằng `chat:send`, hiện lỗi nếu bị `message:rejected`. */
function ChatPanel({
  model,
  members,
  onSend,
  zoneName,
}: {
  model: WorldModel;
  members: MemberDto[];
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
      {rejected ? <p className="error">Không gửi được tin ({rejected.code}).</p> : null}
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
