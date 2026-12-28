import { BUS_RETENTION_MS } from "@xom/core/ports/event-bus";
import type { ServerMessage } from "@xom/protocol";
import type { BusEvent } from "@xom/protocol/bus";
import { messageDefByType } from "@xom/protocol/realtime";
import { type Conn, isDead } from "./connection.ts";

type ProgressEvent = Extract<BusEvent, { type: "quest.progressed" }>;

interface QuestProgressDeps {
  connections: (spaceId: string) => ReadonlyMap<string, Conn> | undefined;
  now: () => number;
  encode: (message: ServerMessage) => Uint8Array | null;
  sendBytes: (conn: Conn, bytes: Uint8Array) => void;
  timers?: boolean;
}

interface QuestWindow {
  spaceId: string;
  latestT: number;
  ids: Set<string>;
  receivedAt: number;
  nextAt: number;
  pending?: Uint8Array;
  timer?: ReturnType<typeof setTimeout>;
}

export function createQuestProgressSync({ connections, now, encode, sendBytes, timers }: QuestProgressDeps) {
  const interval = messageDefByType.get("quest:progressed")?.rate?.perMs;
  if (!interval) throw new Error("Missing quest:progressed rate");
  const quests = new Map<string, QuestWindow>();
  const pending = new Set<QuestWindow>();

  const flush = (quest: QuestWindow, at: number) => {
    if (!quest.pending) return;
    if (at < quest.nextAt) {
      if (timers !== false && !quest.timer) {
        quest.timer = setTimeout(() => {
          quest.timer = undefined;
          flush(quest, now());
        }, quest.nextAt - at);
      }
      return;
    }
    clearTimeout(quest.timer);
    quest.timer = undefined;
    pending.delete(quest);
    const bytes = quest.pending;
    quest.pending = undefined;
    const recipients = connections(quest.spaceId);
    if (!recipients) return;
    for (const conn of recipients.values()) {
      if (conn.state !== "joined" || isDead(conn)) continue;
      sendBytes(conn, bytes);
      quest.nextAt = at + interval;
    }
  };

  const handle = ({ spaceId, busEventId, t, data }: ProgressEvent) => {
    if (!spaceId || data.scope !== "space" || !connections(spaceId)?.size) return;
    const at = now();
    const { questId, progress, target, completed } = data;
    const key = `${spaceId}:${questId}`;
    const quest = quests.get(key) ?? {
      spaceId,
      latestT: t,
      ids: new Set<string>(),
      receivedAt: at,
      nextAt: 0,
    };
    if (t < quest.latestT || quest.ids.has(busEventId)) return;
    const bytes = encode({ type: "quest:progressed", questId, progress, target, completed, t });
    if (!bytes) throw new Error("Failed to encode quest:progressed");

    if (t > quest.latestT) quest.ids.clear();
    quest.ids.add(busEventId);
    quest.latestT = t;
    quest.receivedAt = at;
    quest.pending = bytes;
    quests.delete(key);
    quests.set(key, quest);
    pending.add(quest);
    flush(quest, at);
  };

  const tick = (at: number) => {
    if (timers === false) for (const quest of pending) flush(quest, at);
    for (const [key, quest] of quests) {
      if (at - quest.receivedAt <= BUS_RETENTION_MS) break;
      quests.delete(key);
    }
  };

  const stop = () => {
    for (const quest of pending) clearTimeout(quest.timer);
    pending.clear();
    quests.clear();
  };

  return { handle, tick, stop };
}
