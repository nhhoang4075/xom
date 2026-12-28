"use client";

import { PROXIMITY_ON_TILES, TILE_PX } from "@xom/core/sim";
import type { NPC_PROFILES, NpcReply, NpcRequest, ServerMessage } from "@xom/protocol";
import { Button, Icon, Tooltip } from "@xom/ui";
import type { WorldView } from "@xom/world-view";
import { ArrowDown, Brain, CornerDownLeft, Gamepad2, MessageCircle, X } from "lucide-react";
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { LookFigure } from "#src/components/look-figure.tsx";
import type { HeldKeys } from "#src/lib/world/input.ts";
import { canMove } from "#src/lib/world/map-controls.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
import type { NpcChannel } from "#src/lib/world/npc-channel.ts";
import { useToast } from "#src/providers/toast.tsx";
import composer from "./chat/chat-composer.module.css";
import surface from "./hud/hud-surface.module.css";
import prompt from "./interact-prompt.module.css";
import styles from "./npc-dialog.module.css";
import { type CreateAttempt, NpcProposalCard } from "./npc-proposal-card.tsx";

type NpcProfile = (typeof NPC_PROFILES)[number];
type NpcLineView = {
  id: string;
  mine: boolean;
  text: string;
  event?: boolean;
  sources?: NpcReply["sources"];
  proposal?: NpcReply["proposal"];
  proposalApplied?: boolean;
  createAttempt?: { current: CreateAttempt };
  quiz?: NpcReply["quiz"];
  quizAnswered?: boolean;
  radio?: NpcReply["radio"];
};

function clearRadioProposals(lines: NpcLineView[]) {
  return lines.map((line) => (line.radio ? { ...line, radio: undefined } : line));
}

function keepProposalCards(restored: NpcLineView[], previous: NpcLineView[]) {
  const cards = new Map(previous.filter((line) => line.proposal).map((line) => [line.id, line]));
  return restored.map((line) => {
    const card = cards.get(line.id);
    if (!card) return line;
    const { proposal, proposalApplied, createAttempt } = card;
    return { ...line, proposal, proposalApplied, createAttempt };
  });
}

function acceptsTalk(state: Extract<ServerMessage, { type: "npc:state" }>): boolean {
  return state.status === "idle" || state.status === "talking" || state.navigating === true;
}

function closestNpc(model: WorldModel, now: number): NpcProfile["key"] | null {
  const self = model.self;
  if (!self) return null;
  const from = model.positionOf(self, now);
  const available = [...model.npcs.entries()]
    .flatMap(([key, state]) => {
      if (!acceptsTalk(state)) return [];
      const npc = model.byUser(state.userId);
      if (!npc || model.elevationOf(self, now) !== model.elevationOf(npc, now)) return [];
      const to = model.positionOf(npc, now);
      const distance = Math.hypot(to.x - from.x, to.y - from.y);
      return distance <= PROXIMITY_ON_TILES * TILE_PX ? [{ key, distance }] : [];
    })
    .sort((a, b) => a.distance - b.distance);
  return available[0]?.key ?? null;
}

function safeSourceUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

function QuizCard({
  quiz,
  disabled,
  onAnswer,
  onEnd,
}: {
  quiz: NonNullable<NpcReply["quiz"]>;
  disabled: boolean;
  onAnswer: (choice: number) => void;
  onEnd?: () => void;
}) {
  return (
    <section className={styles.quiz} aria-label="Đố vui">
      <div className={styles.quizHeading}>
        <strong>Đố vui</strong>
        <span>
          {quiz.finished
            ? `Kết quả ${quiz.score}/${quiz.total}`
            : `Câu ${Math.min(quiz.index + 1, quiz.total)}/${quiz.total} · ${quiz.score} điểm`}
        </span>
        {!quiz.finished && onEnd && (
          <Button size="sm" variant="ghost" disabled={disabled} onClick={onEnd} aria-label="Dừng đố vui">
            Dừng
          </Button>
        )}
      </div>
      <p>{quiz.finished ? `Bạn trả lời đúng ${quiz.score} trên ${quiz.total} câu.` : quiz.question}</p>
      {!quiz.finished && (
        <div className={styles.quizChoices}>
          {quiz.choices.map((choice, index) => (
            <Button
              key={`${quiz.quizId}:${choice}`}
              size="sm"
              variant="secondary"
              disabled={disabled}
              onClick={() => onAnswer(index)}
            >
              {choice}
            </Button>
          ))}
        </div>
      )}
    </section>
  );
}

function RadioCard({
  radio,
  pending,
  onSend,
}: {
  radio: NonNullable<NpcReply["radio"]>;
  pending: boolean;
  onSend: () => void;
}) {
  const label = radio.action === "play" ? "Phát" : radio.action === "next" ? "Bài tiếp theo" : "Dừng";
  return (
    <section className={styles.radio} aria-label="Điều khiển radio">
      <div>
        <strong>{label}</strong>
        <span>{radio.title}</span>
      </div>
      <Button size="sm" disabled={pending} onClick={onSend}>
        Xác nhận
      </Button>
    </section>
  );
}

export function NpcDialog({
  model,
  profile,
  state,
  open,
  onOpenChange,
  channel,
  heldKeys,
  viewRef,
  canvasRef,
  focusMap,
  spaceId,
  timeZone,
  onMeetupApplied,
}: {
  model: WorldModel;
  profile: NpcProfile;
  state: Extract<ServerMessage, { type: "npc:state" }>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  channel: NpcChannel;
  heldKeys: HeldKeys;
  viewRef: RefObject<WorldView | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  focusMap: () => void;
  spaceId: string;
  timeZone: string;
  onMeetupApplied: () => void;
}) {
  const { toast } = useToast();
  const radioRequest = useRef<number | null>(null);
  const previousStatus = useRef(state.status);
  const [near, setNear] = useState(false);
  const [closest, setClosest] = useState(false);
  const [travel, setTravel] = useState(false);
  const [lines, setLines] = useState<NpcLineView[]>([]);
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
  const field = useRef<HTMLTextAreaElement>(null);
  const [reading, setReading] = useState(false);
  function latest() {
    setReading(false);
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }
  const scroll = useRef<HTMLDivElement>(null);
  const active = useRef(false);
  const requestVersion = useRef(0);
  const quizRequest = useRef<number | null>(null);
  const npc = model.byUser(state.userId);
  const [first, setFirst] = useState(true);
  const talkable = acceptsTalk(state);
  const available = near && closest && !travel && !open && talkable;
  useEffect(() => {
    return () => {
      requestVersion.current++;
      if (active.current) channel.cancel(profile.key);
    };
  }, [channel, profile.key]);
  useEffect(() => {
    let frame = 0;
    function tick() {
      frame = requestAnimationFrame(tick);
      const self = model.self;
      const view = viewRef.current;
      const rect = view?.viewRect();
      if (!self || !npc || !view || !rect) {
        setNear(false);
        setClosest(false);
        return;
      }
      const now = performance.now();
      const from = model.positionOf(self, now);
      const to = model.positionOf(npc, now);
      const elevationMatches = model.elevationOf(self, now) === model.elevationOf(npc, now);
      setNear(elevationMatches && Math.hypot(to.x - from.x, to.y - from.y) <= PROXIMITY_ON_TILES * TILE_PX);
      setClosest(closestNpc(model, now) === profile.key);
      if (anchor.current) {
        setFirst(!model.nearbyInteractables(now).length);
        const scale = view.canvas.clientWidth / rect.width;
        anchor.current.style.transform = `translate(${Math.round((to.x - rect.x) * scale)}px,${Math.round((to.y - rect.y - 68) * scale)}px) translate(-50%,-100%)`;
      }
    }
    tick();
    return () => cancelAnimationFrame(frame);
  }, [model, npc, viewRef, profile.key]);
  useLayoutEffect(() => {
    if (!open) return;
    const input = field.current;
    if (input && input.value === draft) {
      input.style.height = "auto";
      input.style.height = draft ? `${input.scrollHeight}px` : "";
    }
    if (!reading && scroll.current && (lines.length || pending))
      scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [open, draft, lines, pending, reading]);
  useEffect(() => {
    if (open) field.current?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (open || !active.current) return;
    requestVersion.current++;
    setPending(false);
    active.current = false;
  }, [open]);
  function close() {
    requestVersion.current++;
    setPending(false);
    active.current = false;
    onOpenChange(false);
    setTravel(false);
    setError("");
    channel.cancel(profile.key);
    focusMap();
  }
  async function send(input: NpcRequest) {
    if (pending || quizRequest.current === requestVersion.current || radioRequest.current !== null) return;
    const version = ++requestVersion.current;
    if (input.action === "radio_confirm") {
      radioRequest.current = version;
      setLines(clearRadioProposals);
    }
    const isQuiz = input.action === "quiz_answer" || input.action === "quiz_end";
    let indicator: ReturnType<typeof setTimeout> | undefined;
    if (isQuiz) {
      quizRequest.current = version;
      indicator = setTimeout(() => {
        if (version === requestVersion.current) setPending(true);
      }, 350);
    } else {
      setReading(false);
      setPending(true);
    }
    setError("");
    let optimisticId: string | undefined;
    if (input.action === "talk") {
      heldKeys.releaseAll();
      model.autoWalk.cancel();
      setRemaining(undefined);
      active.current = true;
      onOpenChange(true);
    }
    if (input.action === "chat") {
      const lineId = crypto.randomUUID();
      optimisticId = lineId;
      setLines((prev) => [...clearRadioProposals(prev), { id: lineId, mine: true, text: input.text }]);
      setDraft("");
    }
    try {
      const reply = await channel.request(profile.key, input);
      if (reply.userId !== state.userId) return;
      if (version !== requestVersion.current) {
        if (input.action === "radio_confirm" && reply.text) toast.success(reply.text);
        return;
      }
      if (reply.resetAt !== undefined) setResetAt(reply.resetAt);
      if (input.action === "talk" && reply.history) {
        const restored: NpcLineView[] = reply.history.map((line) => ({
          id: line.id,
          mine: line.role === "user",
          text: line.content,
          ...(line.role === "event" && { event: true }),
        }));
        if (reply.quiz)
          restored.push({
            id: `quiz:${reply.quiz.quizId}`,
            mine: false,
            text: "",
            quiz: reply.quiz,
          });
        setLines((previous) => keepProposalCards(restored, previous));
      }
      if (reply.remaining !== undefined) setRemaining(reply.remaining);
      if (
        profile.key === "may" &&
        (input.action === "invite" || reply.tableTennis === true) &&
        (reply.status === "walking" || reply.status === "waiting")
      ) {
        active.current = false;
        onOpenChange(false);
        setTravel(true);
        setDraft("");
        focusMap();
        model.walkToTableTennisSouth();
        return;
      }
      if (input.action === "talk" && (reply.history?.length || reply.quiz)) return;
      const text =
        reply.text ??
        (input.action === "talk" && !reply.quiz
          ? profile.key === "may"
            ? model.hasTableTennis
              ? "Chào cậu! Tớ là Mây. Cậu muốn trò chuyện hay làm một ván bóng bàn với tớ?"
              : "Chào cậu! Tớ là Mây. Hôm nay cậu thế nào?"
            : `Chào cậu, mình là ${profile.displayName}. Cậu cần mình giúp gì?`
          : "");
      if (text || reply.sources?.length || reply.proposal || reply.quiz || reply.radio) {
        if (isQuiz) setReading(false);
        const question = isQuiz
          ? lines.find(
              (line) =>
                line.quiz?.quizId === input.quizId &&
                !line.quizAnswered &&
                !line.quiz.finished &&
                (input.action === "quiz_end" || line.quiz.index === input.index),
            )
          : undefined;
        const choice =
          input.action === "quiz_answer" && reply.quiz ? question?.quiz?.choices[input.choice] : undefined;
        if (reply.radio) setLines(clearRadioProposals);
        const additions: NpcLineView[] = [
          ...(choice ? [{ id: crypto.randomUUID(), mine: true, text: choice }] : []),
          {
            id:
              reply.history?.findLast((line) => line.role === "assistant" && line.content === text)?.id ??
              crypto.randomUUID(),
            mine: false,
            text,
            ...(reply.sources && { sources: reply.sources }),
            ...(reply.proposal && { proposal: reply.proposal, createAttempt: { current: null } }),
            ...(reply.quiz && { quiz: reply.quiz }),
            ...(reply.radio && { radio: reply.radio }),
          },
        ];
        setLines((prev) => [
          ...(question
            ? prev.map((line) => (line.id === question.id ? { ...line, quizAnswered: true } : line))
            : prev),
          ...additions,
        ]);
      }
    } catch (cause) {
      if (version !== requestVersion.current) {
        if (input.action === "radio_confirm")
          toast.error(cause instanceof Error ? cause.message : "Không điều khiển được radio.");
        if (optimisticId) setLines((prev) => prev.filter((line) => line.id !== optimisticId));
        if (input.action === "chat") setDraft((current) => current || input.text);
        return;
      }
      if (optimisticId) setLines((prev) => prev.filter((line) => line.id !== optimisticId));
      if (input.action === "chat") setDraft((current) => current || input.text);
      setError(cause instanceof Error ? cause.message : `Không kết nối được với ${profile.displayName}.`);
    } finally {
      clearTimeout(indicator);
      if (radioRequest.current === version) radioRequest.current = null;
      if (quizRequest.current === version) quizRequest.current = null;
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
      onOpenChange(false);
      focusMap();
    }
  }, [travel, state.status, model, open, pending, focusMap, onOpenChange]);
  return (
    <>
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
                <span>Trò chuyện với {profile.displayName}</span>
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
          aria-label={`Trò chuyện với ${profile.displayName}`}
          className={`${surface.surface} ${styles.dialog}`}
        >
          <header>
            <div className={styles.portrait}>
              {npc && <LookFigure look={profile.look} animated className={styles.figure} />}
            </div>
            <strong>{profile.displayName}</strong>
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
              aria-label={`Tin nhắn hôm nay với ${profile.displayName}`}
              onScroll={({ currentTarget: el }) =>
                setReading(el.scrollHeight - el.scrollTop - el.clientHeight > 24)
              }
            >
              {!lines.length && !pending && !error && (
                <p>
                  {profile.key === "may"
                    ? "Chào cậu! Hôm nay mình làm gì nhỉ?"
                    : `Chào cậu, mình là ${profile.displayName}. Cậu cần mình giúp gì?`}
                </p>
              )}
              {lines.map((line) => (
                <div key={line.id} className={styles.line} data-mine={line.mine}>
                  {line.text ? (
                    <p data-mine={line.mine} data-event={line.event || undefined}>
                      {line.text}
                    </p>
                  ) : null}
                  {line.sources && line.sources.length > 0 ? (
                    <section className={styles.sources} aria-label="Nguồn tham khảo">
                      <span>Nguồn</span>
                      {line.sources.map((source) => {
                        const href = safeSourceUrl(source.url);
                        return href ? (
                          <a
                            key={`${source.title}:${source.url}`}
                            href={href}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {source.title}
                          </a>
                        ) : null;
                      })}
                    </section>
                  ) : null}
                  {line.proposal && line.createAttempt ? (
                    <NpcProposalCard
                      proposal={line.proposal}
                      spaceId={spaceId}
                      timeZone={timeZone}
                      model={model}
                      applied={Boolean(line.proposalApplied)}
                      createAttempt={line.createAttempt}
                      onApplied={(proposal) => {
                        setLines((previous) =>
                          previous.map((other) =>
                            other.id === line.id ? { ...other, proposal, proposalApplied: true } : other,
                          ),
                        );
                        onMeetupApplied();
                      }}
                    />
                  ) : null}
                  {line.quiz?.explanation && (
                    <p className={styles.explanation}>
                      <strong>Câu {line.quiz.index} · </strong>
                      {line.quiz.explanation}
                    </p>
                  )}
                  {line.quiz ? (
                    <QuizCard
                      quiz={line.quiz}
                      disabled={pending || Boolean(line.quizAnswered)}
                      onAnswer={(choice) => {
                        const quiz = line.quiz;
                        if (!quiz) return;
                        void send({
                          action: "quiz_answer",
                          quizId: quiz.quizId,
                          index: quiz.index,
                          choice,
                        });
                      }}
                      onEnd={
                        line.quizAnswered
                          ? undefined
                          : () => {
                              const quiz = line.quiz;
                              if (!quiz) return;
                              void send({ action: "quiz_end", quizId: quiz.quizId });
                            }
                      }
                    />
                  ) : null}
                  {line.radio ? (
                    <RadioCard
                      radio={line.radio}
                      pending={pending}
                      onSend={() => {
                        if (line.radio)
                          void send({ action: "radio_confirm", proposalId: line.radio.proposalId });
                      }}
                    />
                  ) : null}
                </div>
              ))}
              {pending && (
                <small role="status">
                  {radioRequest.current !== null
                    ? "Mây đang đi tới radio…"
                    : `${profile.displayName} đang trả lời…`}
                </small>
              )}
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
            {profile.key === "may" && model.hasTableTennis && (
              <Button size="sm" disabled={pending} onClick={() => void send({ action: "invite" })}>
                <Icon icon={Gamepad2} size={16} />
                Chơi bóng bàn
              </Button>
            )}
            {profile.key === "may" && state.navigating && (
              <Button
                size="sm"
                variant="secondary"
                disabled={pending}
                onClick={() => void send({ action: "stop_following" })}
              >
                Dừng theo
              </Button>
            )}
            {profile.key === "may" && (
              <Button
                size="sm"
                variant="secondary"
                disabled={pending || remaining === 0}
                onClick={() => void send({ action: "chat", text: "Đố mình 5 câu nhé." })}
              >
                <Icon icon={Brain} size={16} />
                Đố vui
              </Button>
            )}
            {remaining !== undefined && (
              <Tooltip
                content={
                  profile.key === "may"
                    ? "AI nhận tên hiển thị, vai trò, trò chuyện hôm nay và kết quả bóng bàn với Mây."
                    : profile.key === "muc"
                      ? "AI nhận tên hiển thị, vai trò và trò chuyện hôm nay; Mực có thể đọc tài liệu bạn yêu cầu và gửi truy vấn tìm kiếm công khai."
                      : "AI nhận tên hiển thị, vai trò và trò chuyện hôm nay; An có thể dùng thông tin sự kiện bạn yêu cầu để tạo, cập nhật, huỷ hoặc trả lời."
                }
              >
                <small>Còn {remaining} lượt AI</small>
              </Tooltip>
            )}
          </div>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!pending && remaining !== 0 && draft.trim())
                void send({ action: "chat", text: draft.trim() });
            }}
          >
            <textarea
              rows={1}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }}
              ref={field}
              aria-label={`Nhắn ${profile.displayName}`}
              readOnly={remaining === 0}
              placeholder={
                remaining === 0 ? "Hôm nay đã hết lượt trò chuyện" : `Nhắn ${profile.displayName}…`
              }
              maxLength={400}
              value={draft}
              onChange={(event) => setDraft(event.currentTarget.value)}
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
