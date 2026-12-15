import type { NpcAssistant } from "@xom/core/ports/npc";
import type { Outgoing, SimResult, SpaceSim } from "@xom/core/sim";
import type { Db } from "@xom/db";
import type { NpcReply, ServerMessage } from "@xom/protocol";
import { type MessageOf, TABLE_TENNIS_WIN_SCORE } from "@xom/protocol/realtime";
import {
  createNpcHistory,
  getNpcSchedule,
  listNpcBusyZones,
  readNpcScore,
  recordNpcScore,
} from "@xom/services";
import { type Conn, isDead } from "#src/connection.ts";
import type { Logger } from "#src/logger.ts";
import { createNpcActor } from "./actor.ts";
import { findNpcPlace } from "./place.ts";

export const residentProfile = {
  key: "may",
  displayName: "Mây",
  look: {
    body: { itemKey: "body_02" },
    hair: { itemKey: "hair_11", variant: "02" },
    outfit: { itemKey: "outfit_11", variant: "04" },
  },
};

export async function createResident(
  sim: SpaceSim,
  userId: string,
  db: Db,
  log: Logger,
  now: () => number,
  emit: (result: SimResult, at: number) => void,
  assistant?: NpcAssistant,
) {
  const { spaceId } = sim;
  const { key } = residentProfile;
  const history = createNpcHistory(db, key, now);
  const busyZones = new Set(await listNpcBusyZones(db, spaceId, now()));
  const actor = createNpcActor(sim, userId, emit, now, busyZones);
  let last = actor.status();
  let lastMatch: string | undefined;
  let writing = Promise.resolve();
  let refreshAt = now() + 10000;
  let pending: Conn | undefined;
  const state = (): MessageOf<"npc:state"> => ({ type: "npc:state", userId, status: actor.status() });
  function receive({ message, to }: Outgoing) {
    if (to.kind === "space" ? to.except === userId : !to.userIds.includes(userId)) return;
    if (message.type === "table_tennis:state") {
      const match = message.match;
      if (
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
    if (actor.status() !== last) {
      last = actor.status();
      emit({ facts: [], out: [{ to: { kind: "space" }, message: state() }] }, now());
    }
  }
  function disconnect(conn: Conn) {
    if (actor.status() === "talking" && actor.owns(conn.userId)) actor.act(conn.userId, "cancel");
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
    if (input.action === "cancel") {
      actor.act(id, "cancel");
      respond();
      return;
    }
    if (pending || !actor.act(id, input.action === "chat" ? "talk" : input.action))
      return respond({}, "Cậu đến gần hơn hoặc thử lại sau nhé.");
    if (input.action === "invite") return respond();
    pending = conn;
    const active = () => live() && actor.owns(id) && actor.status() === "talking";
    async function run() {
      const session = await history.open(spaceId, id);
      const snapshot = await session.snapshot();
      if (!active()) return;
      if (input.action !== "chat") return respond(snapshot);
      if (!assistant) return respond({}, "AI đang tạm nghỉ. Cậu vẫn có thể rủ tớ chơi bóng bàn.");
      const profile = sim.avatarOf(id);
      if (!profile || !(await session.reserve())) return respond({}, "Hôm nay hết lượt trò chuyện rồi.");
      try {
        await writing;
        const score = await readNpcScore(db, spaceId, id, key);
        if (!active()) return;
        const answer = await assistant({
          score,
          displayName: profile.displayName,
          role: conn.role,
          history: snapshot.history,
          text: input.text,
        });
        if (!active()) return;
        if (!session.current()) return respond({}, "Đã sang ngày mới. Cậu nhắn lại nhé.");
        let text: string;
        let place: NpcReply["place"];
        switch (answer.type) {
          case "find_place":
            place = findNpcPlace(sim, id, answer.place, now(), busyZones);
            text = place ? `Tớ đã đánh dấu ${place.name} trên bản đồ.` : "Tớ chưa tìm thấy đường đến đó.";
            break;
          case "get_today_schedule":
            text = await getNpcSchedule(db, spaceId, id, now());
            break;
          case "play_table_tennis":
            text = actor.act(id, "invite")
              ? "Đi thôi! Tớ đánh phía trên, cậu ở phía dưới nhé."
              : "Giờ chưa ra bàn được. Cậu thử lại nhé.";
            break;
          case "text":
            text = answer.text;
            break;
        }
        const saved = await session.finish(
          input.text,
          text,
          answer.type === "get_today_schedule" || answer.type === "find_place",
        );
        if (!saved) return respond({}, "Đã sang ngày mới. Cậu nhắn lại nhé.");
        respond({ ...saved, place });
      } finally {
        await session.release();
      }
    }
    void run()
      .catch(() => {
        if (input.action === "talk") disconnect(conn);
        respond({}, "Tớ chưa trả lời được. Cậu thử lại nhé.");
      })
      .finally(() => {
        pending = undefined;
      });
  }
  return { state, receive, step, request, disconnect, flush: () => writing };
}
