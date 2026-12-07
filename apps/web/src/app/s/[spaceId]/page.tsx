"use client";

import { createMap, templateMap } from "@xom/core/sim";
import type { Member, Space } from "@xom/protocol";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import { loadMediaClientFactory } from "#src/lib/media/client-loader.ts";
import { deviceSettingsStore } from "#src/lib/media/device-settings.ts";
import { MediaSession } from "#src/lib/media/session.ts";
import { mediaWorldSource } from "#src/lib/media/world-source.ts";
import { type ConnStatus, WorldClient } from "#src/lib/world/client.ts";
import { HeldKeys, moveKey, steer } from "#src/lib/world/input.ts";
import { canMove, formatKnockSummary } from "#src/lib/world/map-controls.ts";
import { WorldModel } from "#src/lib/world/model.ts";
import { TickRunner } from "#src/lib/world/tick-runner.ts";
import { useRequireMe } from "#src/providers/auth.tsx";
import { MediaProvider } from "#src/providers/media-provider.tsx";
import { ChatPanel } from "./_components/chat-panel.tsx";
import { ConnectionNotice } from "./_components/hud/connection-notice.tsx";
import { Dock } from "./_components/hud/dock.tsx";
import { DoorNotice } from "./_components/hud/door-notice.tsx";
import { HudFrame } from "./_components/hud/hud-frame.tsx";
import { RoomChip } from "./_components/hud/room-chip.tsx";
import { SidePanel } from "./_components/hud/side-panel.tsx";
import { SpaceCard } from "./_components/hud/space-card.tsx";
import { useChatUnread } from "./_components/hud/use-chat-unread.ts";
import { useSidePanel } from "./_components/hud/use-side-panel.ts";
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
  const mediaSession = useMemo(
    () =>
      new MediaSession({
        world: mediaWorldSource(model),
        settings: deviceSettingsStore,
        loadFactory: loadMediaClientFactory,
        sendRenew: (mediaRoom) => clientRef.current?.send({ type: "media:renew", mediaRoom }) ?? false,
        now: () => Date.now(),
      }),
    [model],
  );
  const canUseMediaKeys = useCallback(() => canMove(document.activeElement, canvasRef.current), []);
  const tickRunner = useMemo(
    () =>
      new TickRunner({
        clock: model.clock,
        lead: model.lead,
        intent: () => steer(heldKeys.intent(), model.autoWalk),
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
  const focusMap = useCallback(() => canvasRef.current?.focus(), []);
  const { panel, toggle: togglePanel, closeToOpener } = useSidePanel(focusMap);
  const { unread, observe: observeChat } = useChatUnread(panel === "chat");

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
        mediaSession.handleMessage(msg);
        if (msg.type === "chat:message") observeChat(msg.chatMessage.senderId, model.selfUserId);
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
        if (s !== "open") model.autoWalk.cancel();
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
  }, [me, spaceId, model, tickRunner, mediaSession, rerender, observeChat]);

  // keyboard → movement intents (chỉ khi bản đồ đang có focus theo spec/10-ui.md §7.1)
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const k = moveKey(e.code);
      if (!k || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!canMove(document.activeElement, canvasRef.current)) return;
      e.preventDefault();
      model.autoWalk.cancel();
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
  }, [heldKeys, tickRunner, model]);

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

  const peopleInZone = zoneId ? [...model.avatars.values()].filter((a) => a.zoneId === zoneId).length : 0;
  const connectionText =
    status === "closed" && statusDetail
      ? statusDetail === "forbidden"
        ? "Bạn không phải thành viên của xóm này."
        : "Không vào được xóm."
      : STATUS_TEXT[status];

  return (
    <MediaProvider session={mediaSession} canUseKeys={canUseMediaKeys}>
      <div className="space-screen">
        <main className="space-stage">
          <WorldMap
            model={model}
            spaceName={space?.name}
            templateKey={space?.templateKey}
            canvasRef={canvasRef}
          />
        </main>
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
        <HudFrame
          start={
            <>
              <SpaceCard spaceId={spaceId} name={space?.name} />
              <RoomChip
                zone={zone}
                peopleCount={peopleInZone}
                onLock={() => clientRef.current?.lockZone()}
                onUnlock={() => clientRef.current?.unlockZone()}
              />
            </>
          }
          notices={
            <>
              {connectionText ? (
                <ConnectionNotice text={connectionText} tone={status === "closed" ? "danger" : "warning"} />
              ) : null}
              {knocksForMe.length > 0 && zone ? (
                <KnockCard
                  knocks={knocksForMe.map((knock) => ({
                    ...knock,
                    photoKey:
                      members.find((member) => member.user.userId === knock.userId)?.user.photoKey ?? null,
                  }))}
                  zoneName={zone.name}
                  now={now}
                  onAnswer={(userId, accept) => clientRef.current?.answerKnock(userId, accept)}
                />
              ) : null}
              <DoorNotice
                inZone={!!zone}
                blocked={blocked}
                blockedZoneName={blockedZone?.name}
                myKnock={myKnock}
                myKnockZoneName={myKnockZone?.name}
                onKnock={(blockedZoneId) => clientRef.current?.knock(blockedZoneId)}
                onCancelKnock={(knockZoneId) => clientRef.current?.cancelKnock(knockZoneId)}
              />
            </>
          }
          dock={<Dock panel={panel} unread={unread} onToggle={togglePanel} />}
          panel={
            <SidePanel
              open={panel}
              onClose={closeToOpener}
              chat={
                <ChatPanel
                  model={model}
                  members={members}
                  onSend={(ch, text) => clientRef.current?.chat(ch, text)}
                  zoneName={zone?.name}
                  visible={panel === "chat"}
                />
              }
              people={<MemberPanel model={model} members={members} />}
            />
          }
        />
      </div>
    </MediaProvider>
  );
}
