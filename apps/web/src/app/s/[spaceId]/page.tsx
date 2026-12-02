"use client";

import { createMap, templateMap } from "@xom/core/sim";
import type { Member, Space } from "@xom/protocol";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import { type ConnStatus, WorldClient } from "#src/lib/world/client.ts";
import { HeldKeys, moveKey } from "#src/lib/world/input.ts";
import { canMove, formatKnockSummary } from "#src/lib/world/map-controls.ts";
import { WorldModel } from "#src/lib/world/model.ts";
import { TickRunner } from "#src/lib/world/tick-runner.ts";
import { useRequireMe } from "#src/providers/auth.tsx";
import { ChatPanel } from "./_components/chat-panel.tsx";
import { KnockCard } from "./_components/knock-card.tsx";
import { MemberPanel } from "./_components/member-panel.tsx";
import { WorldMap } from "./_components/world-map.tsx";

/** Chữ hiển thị trên thanh đầu cho từng {@link ConnStatus}. */
const STATUS_TEXT: Record<ConnStatus, string> = {
  connecting: "Đang kết nối…",
  open: "",
  reconnecting: "Mất kết nối, đang nối lại…",
  closed: "Đã ngắt kết nối.",
};

/**
 * Màn hình trong xóm `/s/<spaceId>` (S10, spec/11): bản đồ ({@link WorldMap}, Phaser), HUD khoá phòng / xin vào, danh sách thành viên và chat.
 * REST: `GET /spaces/:id`, `GET /spaces/:id/members`. Realtime qua {@link WorldClient}: nhận `space:snapshot`, `avatars:delta`, `zone:*`, `chat:*` vào {@link WorldModel}; gửi `avatar:move` (phím WASD/mũi tên), `chat:send`, `zone:lock`/`unlock`, `zone:knock`/`cancel_knock`/`answer`.
 */
const TICK_CHECK_MS = 10;

export default function SpacePage() {
  const { spaceId } = useParams<{ spaceId: string }>();
  const me = useRequireMe();
  const model = useMemo(() => new WorldModel(), []);
  const clientRef = useRef<WorldClient | null>(null);
  const heldKeys = useMemo(() => new HeldKeys(), []);
  const tickRunner = useMemo(
    () =>
      new TickRunner({
        clock: model.clock,
        lead: model.lead,
        intent: () => heldKeys.intent(),
        send: ({ tick, dx, dy }) => clientRef.current?.move(tick, dx, dy) ?? false,
        record: (tick, input, now) => model.predictor?.record(tick, input, now),
      }),
    [model, heldKeys],
  );
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [, setRev] = useState(0);
  const [status, setStatus] = useState<ConnStatus>("connecting");
  const [statusDetail, setStatusDetail] = useState<string | undefined>();
  const [space, setSpace] = useState<Space | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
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

  // The predictor uses the same template map as the server; no prediction until it is known.
  const templateKey = space?.templateKey;
  useEffect(() => {
    if (templateKey) model.setMap(createMap(templateMap(templateKey)));
  }, [model, templateKey]);

  // realtime connection
  useEffect(() => {
    if (!me) return;
    const client = new WorldClient(spaceId, {
      onMessage: (msg) => {
        const change = model.apply(msg, performance.now());
        if (msg.type === "space:snapshot") tickRunner.resync();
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
      onPong: (pong, clientRecvTime) => model.recordPong(pong, clientRecvTime),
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
  }, [me, spaceId, model, tickRunner, rerender]);

  // keyboard → movement intents (chỉ khi bản đồ đang có focus theo spec/10-ui.md §7.1)
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const k = moveKey(e.code);
      if (!k || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!canMove(document.activeElement, canvasRef.current)) return;
      e.preventDefault();
      if (!e.repeat) heldKeys.press(k);
    };
    const up = (e: KeyboardEvent) => {
      const k = moveKey(e.code);
      if (k) heldKeys.release(k);
    };
    const stop = () => heldKeys.releaseAll();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", stop);
    document.addEventListener("visibilitychange", stop);
    const timer = setInterval(() => tickRunner.run(performance.now()), TICK_CHECK_MS);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", stop);
      document.removeEventListener("visibilitychange", stop);
      clearInterval(timer);
    };
  }, [heldKeys, tickRunner]);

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
        <WorldMap
          model={model}
          spaceName={space?.name}
          templateKey={space?.templateKey}
          canvasRef={canvasRef}
        />
        <div aria-live="assertive" className="sr-only">
          {status === "closed" && statusDetail
            ? statusDetail === "forbidden"
              ? "Bạn không phải thành viên của xóm này."
              : statusDetail === "kicked"
                ? "Bạn đã bị mời ra khỏi xóm."
                : "Không vào được xóm."
            : status === "reconnecting"
              ? "Mất kết nối, đang nối lại…"
              : knocksForMe.length > 0 && zone
                ? formatKnockSummary(knocksForMe, zone.name)
                : ""}
        </div>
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
          {knocksForMe.length > 0 && zone ? (
            <KnockCard
              knocks={knocksForMe}
              zoneName={zone.name}
              now={now}
              onAnswer={(userId, accept) => clientRef.current?.answerKnock(userId, accept)}
            />
          ) : null}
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
