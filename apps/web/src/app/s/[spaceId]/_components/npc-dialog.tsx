"use client";

import { PROXIMITY_ON_TILES, TILE_PX } from "@xom/core/sim";
import type { NpcReply, NpcRequest } from "@xom/protocol";
import { Button, Icon } from "@xom/ui";
import type { WorldView } from "@xom/world-view";
import { ArrowDown, CornerDownLeft, Gamepad2, MapPin, MessageCircle, X } from "lucide-react";
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { LookFigure } from "#src/components/look-figure.tsx";
import type { HeldKeys } from "#src/lib/world/input.ts";
import { canMove } from "#src/lib/world/map-controls.ts";
import { mapPingViewportPoint } from "#src/lib/world/map-ping.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
import type { NpcChannel } from "#src/lib/world/npc-channel.ts";
import composer from "./chat/chat-composer.module.css";
import surface from "./hud/hud-surface.module.css";
import prompt from "./interact-prompt.module.css";
import styles from "./npc-dialog.module.css";

export function NpcDialog({
  model,
  state,
  channel,
  heldKeys,
  viewRef,
  canvasRef,
  focusMap,
}: {
  model: WorldModel;
  state: Pick<NpcReply, "userId" | "status">;
  channel: NpcChannel;
  heldKeys: HeldKeys;
  viewRef: RefObject<WorldView | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  focusMap: () => void;
}) {
  const previousStatus = useRef(state.status);
  const [place, setPlace] = useState<NpcReply["place"]>();
  const [destination, setDestination] = useState<NpcReply["place"]>();
  const pin = useRef<HTMLDivElement>(null);
  const [showNotice, setShowNotice] = useState(true);
  const [near, setNear] = useState(false);
  const [open, setOpen] = useState(false);
  const [travel, setTravel] = useState(false);
  const [lines, setLines] = useState<{ id: string; mine: boolean; text: string }[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [remaining, setRemaining] = useState<number>();
  const [pending, setPending] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const [resetAt, setResetAt] = useState<number>();
  useEffect(() => {
    if (!resetAt) return;
    const now = () => model.estimatedServerNow(performance.now(), Date.now());
    function reset() {
      if (!resetAt || now() < resetAt) return;
      setPlace(undefined);
      setShowNotice(true);
      setDestination(undefined);
      setLines([]);
      setRemaining(undefined);
      setError("");
      setResetAt(undefined);
    }
    const timer = setTimeout(reset, Math.max(0, resetAt - now() + 50));
    document.addEventListener("visibilitychange", reset);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", reset);
    };
  }, [resetAt, model]);
  useEffect(() => {
    if (!destination) return;
    const timer = setTimeout(() => setDestination(undefined), 15000);
    return () => clearTimeout(timer);
  }, [destination]);
  const field = useRef<HTMLTextAreaElement>(null);
  const [reading, setReading] = useState(false);
  function latest() {
    setReading(false);
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }
  const scroll = useRef<HTMLDivElement>(null);
  const active = useRef(false);
  const requestVersion = useRef(0);
  const npc = model.byUser(state.userId);
  const [first, setFirst] = useState(true);
  const available = near && !travel && !open && state.status === "idle";
  useEffect(() => {
    return () => {
      requestVersion.current++;
      if (active.current) channel.cancel();
    };
  }, [channel]);
  useEffect(() => {
    let frame = 0;
    function tick() {
      frame = requestAnimationFrame(tick);
      const self = model.self;
      const view = viewRef.current;
      const rect = view?.viewRect();
      if (!self || !npc || !view || !rect) {
        setNear(false);
        return;
      }
      if (pin.current && destination) {
        const point = mapPingViewportPoint(destination, rect, {
          width: view.canvas.clientWidth,
          height: view.canvas.clientHeight,
        });
        pin.current.hidden = !point;
        if (point) pin.current.style.transform = `translate(${point.x}px,${point.y}px) translate(-50%,-110%)`;
      }
      const now = performance.now();
      const a = model.positionOf(self, now),
        b = model.positionOf(npc, now);
      setNear(
        Math.hypot(b.x - a.x, b.y - a.y) <= PROXIMITY_ON_TILES * TILE_PX &&
          model.elevationOf(self, now) === model.elevationOf(npc, now),
      );
      if (anchor.current) {
        setFirst(!model.nearbyInteractables(now).length);
        const scale = view.canvas.clientWidth / rect.width;
        anchor.current.style.transform = `translate(${Math.round((b.x - rect.x) * scale)}px,${Math.round((b.y - rect.y - 68) * scale)}px) translate(-50%,-100%)`;
      }
    }
    tick();
    return () => cancelAnimationFrame(frame);
  }, [model, npc, viewRef, destination]);
  useLayoutEffect(() => {
    if (!open) return;
    const input = field.current;
    if (input && input.value === draft) {
      input.style.height = "auto";
      input.style.height = draft ? `${input.scrollHeight}px` : "";
    }
    if (!reading && scroll.current && (lines.length || pending || place))
      scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [open, draft, lines, pending, reading, place]);
  useEffect(() => {
    if (open) field.current?.focus({ preventScroll: true });
  }, [open]);
  function close() {
    requestVersion.current++;
    setPending(false);
    active.current = false;
    setOpen(false);
    setTravel(false);
    setPlace(undefined);
    setLines([]);
    setError("");
    setDraft("");
    channel.cancel();
    focusMap();
  }
  async function send(input: NpcRequest) {
    if (pending) return;
    const version = ++requestVersion.current;
    setReading(false);
    setPending(true);
    setError("");
    if (input.action === "talk") {
      setShowNotice(true);
      heldKeys.releaseAll();
      model.autoWalk.cancel();
      setDestination(undefined);
      setPlace(undefined);
      setRemaining(undefined);
      active.current = true;
      setOpen(true);
      setLines([]);
    }
    if (input.action === "chat") {
      setLines((prev) => [...prev, { id: crypto.randomUUID(), mine: true, text: input.text }]);
      setDraft("");
    }
    try {
      const reply = await channel.request(input);
      if (version !== requestVersion.current || reply.userId !== state.userId) return;
      if (input.action === "chat") setShowNotice(false);
      setPlace(reply.place);
      if (reply.resetAt !== undefined) setResetAt(reply.resetAt);
      if (reply.history)
        setLines(
          reply.history.map((line) => ({ id: line.id, mine: line.role === "user", text: line.content })),
        );
      if (reply.remaining !== undefined) setRemaining(reply.remaining);
      if (reply.status === "walking" || reply.status === "waiting") {
        active.current = false;
        setOpen(false);
        setTravel(true);
        setDraft("");
        focusMap();
        model.walkToTableTennisSouth();
        return;
      }
      if (reply.history?.length) return;
      setLines((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          mine: false,
          text: reply.text ?? "Chào cậu! Tớ là Mây. Cậu muốn trò chuyện hay làm một ván bóng bàn với tớ?",
        },
      ]);
    } catch (e) {
      if (version !== requestVersion.current) return;
      if (input.action === "chat") {
        setLines((prev) => prev.slice(0, -1));
        setDraft((current) => current || input.text);
      }
      setError(e instanceof Error ? e.message : "Không kết nối được với Mây.");
    } finally {
      if (version === requestVersion.current) setPending(false);
    }
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.repeat || e.metaKey || e.altKey || e.ctrlKey) return;
      if (open && e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        close();
        return;
      }
      if (
        available &&
        e.code === "KeyE" &&
        canMove(document.activeElement, canvasRef.current) &&
        !model.nearbyInteractables(performance.now()).length
      ) {
        e.preventDefault();
        e.stopImmediatePropagation();
        void send({ action: "talk" });
      }
    }
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });
  useEffect(() => {
    const previous = previousStatus.current;
    previousStatus.current = state.status;
    if (previous === state.status || (state.status !== "idle" && state.status !== "busy")) return;
    if (travel) {
      model.autoWalk.cancel();
      setTravel(false);
    }
    if (open && previous === "talking" && !pending && active.current) {
      active.current = false;
      setOpen(false);
      setPlace(undefined);
      focusMap();
    }
  }, [travel, state.status, model, open, pending, focusMap]);
  return (
    <>
      {destination && (
        <div className={prompt.layer} aria-hidden="true">
          <div ref={pin} hidden className={prompt.anchor}>
            <span className={styles.pin}>
              <Icon icon={MapPin} size={16} />
              {destination.name}
            </span>
          </div>
        </div>
      )}
      {!near && !travel && !open && npc && state.status === "idle" && (
        <button
          type="button"
          className={`${surface.surface} ${styles.find}`}
          onClick={() => {
            focusMap();
            model.walkTo(model.positionOf(npc, performance.now()));
          }}
        >
          Tìm Mây
        </button>
      )}
      {available && (
        <div className={prompt.layer}>
          <div ref={anchor} className={prompt.anchor}>
            <div className={`${surface.surface} ${prompt.list}`}>
              <button
                type="button"
                className={prompt.row}
                data-first={first || undefined}
                onClick={() => void send({ action: "talk" })}
              >
                <kbd className={prompt.key}>
                  {first ? (
                    <span className={prompt.shortcut}>E</span>
                  ) : (
                    <Icon icon={MessageCircle} size={16} />
                  )}
                </kbd>
                <span>Trò chuyện với Mây</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {travel && (
        <div className={`${surface.surface} ${styles.travel}`}>
          {state.status === "walking"
            ? "Cùng Mây đi tới bàn bóng bàn…"
            : "Đứng dưới bàn và nhấn E để chơi với Mây."}
          <Button
            variant="icon"
            size="sm"
            aria-label="Huỷ lời rủ"
            onClick={() => {
              model.autoWalk.cancel();
              close();
            }}
          >
            <Icon icon={X} size={16} />
          </Button>
        </div>
      )}
      {open && (
        <section
          role="dialog"
          aria-label="Trò chuyện với Mây"
          className={`${surface.surface} ${styles.dialog}`}
        >
          <header>
            <div className={styles.portrait}>
              {npc && <LookFigure look={npc.look} animated className={styles.figure} />}
            </div>
            <strong>Mây</strong>
            <span className={styles.badge}>NPC</span>
            <Button variant="icon" shape="pill" size="sm" aria-label="Đóng" onClick={close}>
              <Icon icon={X} size={16} />
            </Button>
          </header>
          <div className={styles.thread}>
            <div
              className={styles.log}
              ref={scroll}
              role="log"
              aria-label="Tin nhắn hôm nay"
              onScroll={({ currentTarget: el }) =>
                setReading(el.scrollHeight - el.scrollTop - el.clientHeight > 24)
              }
            >
              {!lines.length && !pending && !error && <p>Chào cậu! Hôm nay mình làm gì nhỉ?</p>}
              {lines.map((line) => (
                <p key={line.id} data-mine={line.mine}>
                  {line.text}
                </p>
              ))}
              {place && (
                <Button
                  size="sm"
                  disabled={pending}
                  onClick={() => {
                    if (!model.walkTo(place)) {
                      setError("Chưa tìm được đường tới đây.");
                      return;
                    }
                    close();
                    setDestination(place);
                  }}
                >
                  <Icon icon={MapPin} size={16} />
                  Đi tới {place.name}
                </Button>
              )}
              {pending && <small>Mây đang trả lời…</small>}
              {error && <small role="alert">{error}</small>}
            </div>
            {reading && (
              <Button
                type="button"
                className={styles.latest}
                size="sm"
                shape="pill"
                onClick={latest}
                aria-label="Đến tin nhắn mới nhất"
              >
                <Icon icon={ArrowDown} size={16} />
              </Button>
            )}
          </div>
          <div className={styles.actions}>
            <Button size="sm" disabled={pending} onClick={() => void send({ action: "invite" })}>
              <Icon icon={Gamepad2} size={16} />
              Rủ chơi bóng bàn
            </Button>
            {remaining !== undefined && <small>Còn {remaining} lượt AI</small>}
          </div>
          {showNotice && (
            <small>
              Nhà cung cấp AI nhận tên hiển thị, vai trò trong xóm, tin nhắn hôm nay và kết quả đấu với Mây
              (tỉ số trận gần nhất, tổng số trận thắng và thua qua các ngày).
            </small>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!pending && remaining !== 0 && draft.trim())
                void send({ action: "chat", text: draft.trim() });
            }}
          >
            <textarea
              rows={1}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }}
              ref={field}
              aria-label="Nhắn Mây"
              readOnly={remaining === 0}
              placeholder={remaining === 0 ? "Hôm nay đã hết lượt trò chuyện" : "Nhắn Mây…"}
              maxLength={400}
              value={draft}
              onChange={(e) => setDraft(e.currentTarget.value)}
            />
            <Button
              type="submit"
              variant="icon"
              size="sm"
              className={composer.send}
              data-ready={(!pending && remaining !== 0 && !!draft.trim()) || undefined}
              shortcut="Enter"
              disabled={pending || remaining === 0 || !draft.trim()}
              aria-label="Gửi"
            >
              <Icon icon={CornerDownLeft} />
            </Button>
          </form>
        </section>
      )}
    </>
  );
}
