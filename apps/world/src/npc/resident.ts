import type { NpcAssistant } from "@xom/core/ports/npc";
import type { Outgoing, SimResult, SpaceSim } from "@xom/core/sim";
import type { Db } from "@xom/db";
import type { NPC_PROFILES, NpcReply, ServerMessage } from "@xom/protocol";
import { type MessageOf, TABLE_TENNIS_WIN_SCORE } from "@xom/protocol/realtime";
import { createNpcHistory, listNpcBusyZones, readNpcScore, recordNpcScore } from "@xom/services";
import { type Conn, isDead } from "#src/connection.ts";
import type { Logger } from "#src/logger.ts";
import { createNpcActor } from "./actor.ts";
import { applyResidentRadio } from "./tools/radio.ts";
import { createResidentTools } from "./tools/resident-tools.ts";

type ResidentProfile = (typeof NPC_PROFILES)[number];

export async function createResident(
  sim: SpaceSim,
  profile: ResidentProfile,
  userId: string,
  db: Db,
  log: Logger,
  now: () => number,
  emit: (result: SimResult, at: number) => void,
  writeRadio: (update: () => Promise<void>) => Promise<void>,
  assistant?: NpcAssistant,
) {
  const { spaceId } = sim;
  const { key } = profile;
  const history = createNpcHistory(db, key, now);
  const busyZones = new Set(await listNpcBusyZones(db, spaceId, now()));
  const actor = createNpcActor(sim, userId, emit, now, busyZones, key);
  const movementText = (result: ReturnType<typeof actor.move>) =>
    ({
      following: "Tớ sẽ đi theo cậu.",
      stopped: "Tớ đã dừng theo cậu.",
      walking: "Tớ sẽ đi đến phòng đó.",
      unavailable: "Giờ tớ chưa làm được việc đó.",
    })[result];
  const tools = createResidentTools({
    db,
    sim,
    key,
    now,
    move: (id, action, roomId) => movementText(actor.move(id, action, roomId)),
  });
  let last = actor.status();
  let lastNavigating = actor.navigating();
  let lastMatch: string | undefined;
  let writing = Promise.resolve();
  let refreshAt = now() + 10000;
  const pending = new Set<string>();
  const offers = new Map<
    string,
    { conn: Conn; command: NonNullable<NpcReply["radio"]>; expiresAt: number }
  >();
  const playing = "Mây đang chơi bóng bàn. Cậu đợi xong ván nhé.";
  const state = (): MessageOf<"npc:state"> => ({
    type: "npc:state",
    userId,
    npcKey: key,
    status: actor.status(),
    navigating: actor.navigating(),
  });
  function receive({ message, to }: Outgoing) {
    if (to.kind === "space" ? to.except === userId : !to.userIds.includes(userId)) return;
    if (message.type === "table_tennis:state") {
      const match = message.match;
      if (
        key === "may" &&
        match?.phase === "result" &&
        match.winner &&
        match.north?.userId === userId &&
        match.south &&
        match.matchId !== lastMatch
      ) {
        const { north, south, matchId } = match;
        lastMatch = matchId;
        writing = writing
          .then(async () => {
            await recordNpcScore(db, spaceId, south.userId, matchId, south.score, north.score, key);
            if (Math.max(south.score, north.score) !== TABLE_TENNIS_WIN_SCORE || south.score === north.score)
              return;
            await history.record(spaceId, south.userId, {
              kind: "table_tennis_result",
              playerScore: south.score,
              npcScore: north.score,
            });
          })
          .catch(() => log.error("NPC score write failed"));
      }
    }
    actor.receive(message);
  }
  function step() {
    if (now() >= refreshAt) {
      refreshAt = Infinity;
      void listNpcBusyZones(db, spaceId, now())
        .then((ids) => {
          busyZones.clear();
          for (const id of ids) busyZones.add(id);
        })
        .catch(() => {
          for (const zone of sim.map.zones) busyZones.add(zone.zoneId);
          log.warn("NPC room refresh failed");
        })
        .finally(() => {
          refreshAt = now() + 10000;
        });
    }
    actor.step();
    if (actor.status() !== last || actor.navigating() !== lastNavigating) {
      last = actor.status();
      lastNavigating = actor.navigating();
      emit({ facts: [], out: [{ to: { kind: "space" }, message: state() }] }, now());
    }
  }
  function disconnect(conn: Conn) {
    if (offers.get(conn.userId)?.conn === conn) offers.delete(conn.userId);
    actor.disconnect(conn.userId);
  }
  function request(
    conn: Conn,
    msg: MessageOf<"npc:request">,
    send: (conn: Conn, message: ServerMessage) => void,
  ) {
    const id = conn.userId;
    const input = msg.request;
    const live = () => !isDead(conn) && conn.runtime?.conns.get(id) === conn;
    const respond = (data: Partial<NpcReply> = {}, error?: string) => {
      if (live())
        send(conn, {
          type: "npc:replied",
          requestId: msg.requestId,
          reply: { userId, status: actor.status(), ...data },
          error,
        });
    };
    if (input.action === "radio_confirm") {
      const offer = offers.get(id);
      if (
        key !== "may" ||
        !offer ||
        offer.conn !== conn ||
        offer.command.proposalId !== input.proposalId ||
        now() >= offer.expiresAt ||
        !actor.owns(id) ||
        !live() ||
        conn.role === "guest"
      ) {
        return respond({}, "Cậu nhờ tớ đổi nhạc lại nhé.");
      }
      const { command } = offer;
      offers.delete(id);
      let result: string | undefined;
      void actor
        .visitRadio(id, command.spaceItemId, () =>
          writeRadio(async () => {
            result = await applyResidentRadio(
              sim,
              db,
              id,
              userId,
              command,
              now,
              emit,
              () => live() && conn.role !== "guest",
            );
          }),
        )
        .then((ok) => {
          if (ok && result) respond({ text: result });
          else respond({}, "Tớ chưa đổi được nhạc. Cậu thử lại nhé.");
        })
        .catch(() => respond({}, "Tớ chưa đổi được nhạc. Cậu thử lại nhé."));
      return;
    }
    if (input.action === "quiz_answer" || input.action === "quiz_end") {
      if (!actor.owns(id) || !actor.canInteract(id)) {
        respond({}, "Cậu đến gần tớ hơn rồi thử lại nhé.");
        return;
      }
      void tools
        .quiz(id, input)
        .then((reply) => respond(reply))
        .catch(() => respond({}, "Tớ chưa cập nhật được lượt đố vui này."));
      return;
    }
    if (input.action === "stop_following") {
      respond({ text: movementText(actor.move(id, "stop_following")) });
      return;
    }
    if (input.action === "cancel") {
      if (offers.get(id)?.conn === conn) offers.delete(id);
      actor.act(id, "cancel");
      respond();
      return;
    }
    if (actor.playingWithOther(id)) return respond({}, playing);
    if (pending.has(id) || !actor.act(id, input.action === "chat" ? "talk" : input.action))
      return respond({}, "Cậu đến gần hơn hoặc thử lại sau nhé.");
    if (input.action === "invite") return respond(tools.snapshot(id));
    if (input.action === "talk") {
      void history
        .open(spaceId, id)
        .then((session) => session.snapshot())
        .then((snapshot) => respond({ ...snapshot, ...tools.snapshot(id) }))
        .catch(() => respond({}, "Tớ chưa xem lại được cuộc trò chuyện này."));
      return;
    }
    if (input.action !== "chat") return;
    offers.delete(id);
    const requestText = input.text;
    pending.add(id);
    const active = () => live() && actor.owns(id);
    async function run() {
      const session = await history.open(spaceId, id);
      const snapshot = await session.snapshot();
      if (!active()) return;
      if (!assistant)
        return respond(
          {},
          key === "may"
            ? "AI đang tạm nghỉ. Cậu vẫn có thể rủ tớ chơi bóng bàn."
            : "Tớ đang tạm nghỉ. Cậu thử lại nhé.",
        );
      const profile = sim.avatarOf(id);
      if (!profile || !(await session.reserve())) return respond({}, "Hôm nay hết lượt trò chuyện rồi.");
      try {
        const turn = await tools.chat(id, () => active() && session.current(), requestText);
        if (!active()) return;
        if (key === "may") await writing;
        const score = key === "may" ? await readNpcScore(db, spaceId, id, key) : null;
        if (!active()) return;
        const answer = await assistant({
          ...turn.input,
          score,
          displayName: profile.displayName,
          role: conn.role,
          history: snapshot.history,
          text: requestText,
        });
        if (actor.playingWithOther(id)) return respond({}, playing);
        if (!active()) return;
        if (!session.current()) return respond({}, "Đã sang ngày mới. Cậu nhắn lại nhé.");
        let text: string;
        let tableTennis = false;
        switch (answer.type) {
          case "play_table_tennis":
            tableTennis = key === "may" && actor.act(id, "invite");
            text = tableTennis
              ? "Đi thôi! Tớ đánh phía trên, cậu ở phía dưới nhé."
              : "Giờ chưa ra bàn được. Cậu thử lại nhé.";
            break;
          case "text":
            text = answer.text;
            break;
        }
        const saved = await session.finish(requestText, text, turn.private());
        if (!active()) return;
        if (!saved) return respond({}, "Đã sang ngày mới. Cậu nhắn lại nhé.");
        const extra = turn.reply();
        if (extra.radio) offers.set(id, { conn, command: extra.radio, expiresAt: now() + 90_000 });
        respond({ ...saved, text, ...extra, ...(tableTennis ? { tableTennis: true } : {}) });
      } finally {
        await session.release();
      }
    }
    void run()
      .catch(() => {
        if (actor.owns(id)) actor.act(id, "cancel");
        respond({}, "Tớ chưa trả lời được. Cậu thử lại nhé.");
      })
      .finally(() => {
        pending.delete(id);
      });
  }
  return { state, receive, step, request, disconnect, flush: () => writing };
}
