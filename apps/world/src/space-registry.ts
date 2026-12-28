import type { NpcAssistant } from "@xom/core/ports/npc";
import type { UserTopic } from "@xom/core/ports/user-topic";
import type { ZoneRhythmStore } from "@xom/core/ports/zone-rhythm-store";
import type { Outgoing, RecordingFact, SimFact, SimResult } from "@xom/core/sim";
import { isRecordingFact, SpaceSim } from "@xom/core/sim";
import type { Db } from "@xom/db";
import { NPC_PROFILES, type NpcKey, type ServerMessage } from "@xom/protocol";
import type { TableTennisMatch } from "@xom/protocol/realtime";
import {
  createNpcHistory,
  loadPlacedRecorders,
  loadSpaceMap,
  loadZoneHistory,
  loadZoneReservations,
  type QueuedFact,
  readSpaceLevel,
  recordTableTennisResult,
  refreshCoffeeRadioPlaylist,
} from "@xom/services";
import { createResident } from "#src/npc/resident.ts";
import { residentSpawnPosition } from "#src/npc/spawn-position.ts";
import type { Conn } from "./connection.ts";
import type { DedupCache } from "./dedup.ts";
import type { FactWriter } from "./fact-writer.ts";
import type { Logger } from "./logger.ts";
import { TableTennisSpectators } from "./table-tennis-spectators.ts";

export const SPACE_DISPOSE_GRACE_MS = 60_000;

type PersistedSimFact = Exclude<SimFact, RecordingFact>;

export interface SpaceRuntime {
  residents: Map<NpcKey, Awaited<ReturnType<typeof createResident>>>;
  residentUserIds: Set<string>;
  savedMatches: Set<string>;
  spaceId: string;
  sim: SpaceSim;
  spectators: TableTennisSpectators;
  conns: Map<string, Conn>;
  known: Set<string>;
  persistedZoneIds: Set<string>;
  zoneVisits: Map<string, { zoneId: string; id: string }>;
  emptySince: number | null;
  pendingJoins: number;
  radioId?: string;
  radioWrite?: Promise<void>;
  expiringRadio?: boolean;
}

export interface SpaceRuntimesDeps {
  npcSpaces?: ReadonlySet<string>;
  assistant?: NpcAssistant;
  db: Db;
  log: Logger;
  newId: () => string;
  random: () => number;
  now: () => number;
  writer: FactWriter;
  dedup: DedupCache;
  userTopic: UserTopic;
  userConns: ReadonlyMap<string, ReadonlySet<Conn>>;
  zoneRhythmStore?: ZoneRhythmStore;
  sendBytes: (conn: Conn, bytes: Uint8Array) => void;
  encode: (msg: ServerMessage) => Uint8Array | null;
  onOutgoing: (rt: SpaceRuntime, outgoing: Outgoing[]) => void;
  onRecordingFacts?: (rt: SpaceRuntime, facts: readonly RecordingFact[]) => void;
}

export function createSpaceRuntimes(d: SpaceRuntimesDeps) {
  const {
    db,
    log,
    newId,
    random,
    now,
    writer,
    dedup,
    userTopic,
    zoneRhythmStore,
    userConns,
    sendBytes,
    encode,
    onOutgoing,
    onRecordingFacts,
  } = d;
  const ready = new Map<string, SpaceRuntime>();
  const creating = new Map<string, Promise<SpaceRuntime>>();
  const pendingTopics = new Set<Promise<void>>();

  const normalizeFact = (rt: SpaceRuntime, f: PersistedSimFact): PersistedSimFact | null => {
    if ("userId" in f && rt.residentUserIds.has(f.userId)) return null;
    if (f.kind === "chat_sent") {
      const m = f.chatMessage;
      return m.channel !== "zone" || (m.zoneId !== null && rt.persistedZoneIds.has(m.zoneId)) ? f : null;
    }
    if (f.kind === "zone_entered" || f.kind === "zone_left") {
      return rt.persistedZoneIds.has(f.zoneId) ? f : null;
    }
    if (f.kind === "focus_started") {
      return f.zoneId && !rt.persistedZoneIds.has(f.zoneId) ? { ...f, zoneId: null } : f;
    }
    if (f.kind === "focus_rhythm_changed") {
      return f.zoneId && !rt.persistedZoneIds.has(f.zoneId) ? { ...f, zoneId: null } : f;
    }
    return f;
  };

  const route = (rt: SpaceRuntime, out: Outgoing, at: number, replyTo?: Conn) => {
    const msg = out.message;
    if (out.to.kind === "users" && msg.type === "chat:message" && msg.chatMessage.channel === "dm") {
      for (const userId of new Set(out.to.userIds)) {
        const publishing = userTopic
          .publish(userId, msg)
          .catch((err) => log.error("user topic publish failed", err))
          .finally(() => pendingTopics.delete(publishing));
        pendingTopics.add(publishing);
      }
      return;
    }
    if (out.to.kind === "users" && msg.type === "space:snapshot") {
      for (const id of out.to.userIds) {
        const c = rt.conns.get(id);
        if (!c) continue;
        c.spaceLevel = Math.max(c.spaceLevel, msg.spaceLevel);
        const bytes = encode({ ...msg, spaceLevel: c.spaceLevel });
        if (bytes) sendBytes(c, bytes);
      }
      return;
    }
    const bytes = encode(msg);
    if (!bytes) return;
    if (msg.type === "rhythm:state" && zoneRhythmStore) {
      if (!msg.zoneRhythm) {
        void zoneRhythmStore
          .delete(msg.zoneId)
          .catch((err) => log.error("failed to delete zone rhythm", err));
      } else {
        const emptySince = rt.sim.zoneRhythmEmptySince(msg.zoneId);
        const ttlMs = emptySince === null ? null : 10 * 60_000 - (at - emptySince);
        void zoneRhythmStore
          .save(
            {
              zoneId: msg.zoneId,
              rhythm: msg.zoneRhythm.rhythm,
              startedAt: msg.zoneRhythm.startedAt,
              startedBy: msg.zoneRhythm.startedBy,
            },
            ttlMs,
          )
          .catch((err) => log.error("failed to save zone rhythm", err));
      }
    }
    if (out.to.kind === "space") {
      for (const c of rt.conns.values()) {
        if (c.userId === out.to.except) continue;
        if (msg.type === "space:level_changed") {
          if (msg.spaceLevel <= c.spaceLevel) continue;
          c.spaceLevel = msg.spaceLevel;
        }
        sendBytes(c, bytes);
      }
      return;
    }
    if (
      replyTo &&
      (msg.type === "message:acked" || msg.type === "message:rejected") &&
      out.to.userIds.includes(replyTo.userId)
    ) {
      sendBytes(replyTo, bytes);
      return;
    }
    if (msg.type === "focus:started" || msg.type === "focus:check" || msg.type === "focus:ended") {
      for (const id of new Set(out.to.userIds)) for (const c of userConns.get(id) ?? []) sendBytes(c, bytes);
      return;
    }
    for (const id of out.to.userIds) {
      const c = rt.conns.get(id);
      if (c) sendBytes(c, bytes);
    }
  };

  const saveResult = (rt: SpaceRuntime, match: TableTennisMatch, at: number) => {
    const { matchId, phase, winner, north, south } = match;
    if (phase !== "result" || !winner || !north || !south || rt.savedMatches.has(matchId)) return;
    const [won, lost] = winner === "north" ? [north, south] : [south, north];
    if (rt.residentUserIds.has(won.userId) || rt.residentUserIds.has(lost.userId)) return;
    rt.savedMatches.add(matchId);
    recordTableTennisResult(
      { db },
      {
        id: matchId,
        spaceId: rt.spaceId,
        winnerId: won.userId,
        loserId: lost.userId,
        winnerScore: won.score,
        loserScore: lost.score,
        finishedAt: new Date(at),
      },
    ).catch((err) => {
      rt.savedMatches.delete(matchId);
      log.error("failed to save table tennis result", err);
    });
  };

  const emit = (rt: SpaceRuntime, res: SimResult, at: number, replyTo?: Conn) => {
    let lastMatch: TableTennisMatch | undefined;
    const liveBefore = rt.spectators.liveTableKeys().join();
    for (const o of res.out) {
      for (const resident of rt.residents.values()) resident.receive(o);
      route(rt, o, at, replyTo);
      const m = o.message;
      if (m.type === "table_tennis:state" && m.match && m.match !== lastMatch) {
        lastMatch = m.match;
        rt.spectators.update(m.match);
        saveResult(rt, m.match, at);
      }
      if (m.type === "message:acked" && o.to.kind === "users" && o.to.userIds[0])
        dedup.set(o.to.userIds[0], m, at);
    }
    const live = rt.spectators.liveTableKeys();
    if (live.join() !== liveBefore)
      route(
        rt,
        { to: { kind: "space" }, message: { type: "table_tennis:tables_changed", tableKeys: live } },
        at,
      );
    onOutgoing(rt, res.out);
    if (res.facts.length === 0) return;
    const queued: QueuedFact[] = [];
    const recordingFacts: RecordingFact[] = [];
    for (const raw of res.facts) {
      if (isRecordingFact(raw)) {
        recordingFacts.push(raw);
        continue;
      }
      const fact = normalizeFact(rt, raw);
      if (!fact) continue;
      if (fact.kind === "zone_entered") {
        const id = newId();
        rt.zoneVisits.set(fact.userId, { zoneId: fact.zoneId, id });
        queued.push({ spaceId: rt.spaceId, fact: { ...fact, zoneVisitId: id } });
      } else if (fact.kind === "zone_left") {
        const visit = rt.zoneVisits.get(fact.userId);
        if (visit?.zoneId !== fact.zoneId) continue;
        rt.zoneVisits.delete(fact.userId);
        queued.push({ spaceId: rt.spaceId, fact: { ...fact, zoneVisitId: visit.id } });
      } else {
        queued.push({ spaceId: rt.spaceId, fact });
      }
    }
    writer.enqueue(queued);
    if (recordingFacts.length > 0) onRecordingFacts?.(rt, recordingFacts);
  };

  const createRuntime = async (spaceId: string): Promise<SpaceRuntime> => {
    const [{ data, persistedZoneIds }, coffeeRadio, recorders, spaceLevel, reservations] = await Promise.all([
      loadSpaceMap({ db }, spaceId),
      refreshCoffeeRadioPlaylist({ db }, spaceId, now).then((value) => value?.radio),
      loadPlacedRecorders({ db }, spaceId),
      readSpaceLevel({ db }, spaceId),
      loadZoneReservations({ db }, spaceId, new Date(now())),
    ]);
    const spaceItems = [coffeeRadio, ...recorders].filter((item) => item !== undefined);
    const sim = new SpaceSim({
      spaceId,
      map: data,
      newId,
      random,
      spaceItems,
      spaceLevel,
    });
    const t = now();
    sim.setReservations(reservations, t);
    if (zoneRhythmStore) {
      try {
        const savedRhythms = await zoneRhythmStore.load([...persistedZoneIds]);
        for (const rhythm of savedRhythms) {
          sim.restoreRhythm(rhythm, t);
          const ttlMs = rhythm.ttlMs ?? 10 * 60_000;
          await zoneRhythmStore.save(
            {
              zoneId: rhythm.zoneId,
              rhythm: rhythm.rhythm,
              startedAt: rhythm.startedAt,
              startedBy: rhythm.startedBy,
            },
            ttlMs,
          );
        }
      } catch (err) {
        log.error(`failed to load zone rhythms for space ${spaceId}`, err);
      }
    }
    for (const zoneId of persistedZoneIds)
      sim.seedZoneHistory(zoneId, await loadZoneHistory({ db }, spaceId, zoneId, t));
    const rt: SpaceRuntime = {
      spaceId,
      sim,
      spectators: new TableTennisSpectators(encode, sendBytes),
      conns: new Map(),
      known: new Set(),
      persistedZoneIds,
      zoneVisits: new Map(),
      emptySince: null,
      pendingJoins: 0,
      radioId: coffeeRadio?.spaceItemId,
      residents: new Map(),
      residentUserIds: new Set(),
      savedMatches: new Set(),
    };
    if (d.npcSpaces?.has("*") || d.npcSpaces?.has(spaceId)) {
      for (const profile of NPC_PROFILES) {
        const userId = newId();
        const savedPosition = residentSpawnPosition(sim, profile.key);
        if (profile.key === "muc" && !savedPosition) {
          log.warn("NPC muc unavailable: focus zone is missing or has no safe place");
          continue;
        }
        try {
          const resident = await createResident(
            sim,
            profile,
            userId,
            db,
            log,
            now,
            (result, time) => emit(rt, result, time),
            (update) => writeRadio(rt, update),
            d.assistant,
          );
          rt.residents.set(profile.key, resident);
          rt.residentUserIds.add(userId);
          emit(
            rt,
            sim.join(
              {
                userId,
                handle: `npc_${profile.key}`,
                displayName: profile.displayName,
                look: profile.look,
                role: "member",
                npc: true,
                savedPosition,
              },
              t,
            ),
            t,
          );
        } catch {
          log.warn(`NPC ${profile.key} unavailable`);
          rt.residents.delete(profile.key);
          rt.residentUserIds.delete(userId);
          if (sim.hasAvatar(userId)) sim.leave(userId, t);
        }
      }
    }
    ready.set(spaceId, rt);
    return rt;
  };

  const runtimeFor = (spaceId: string): Promise<SpaceRuntime> => {
    const have = ready.get(spaceId);
    if (have) return Promise.resolve(have);
    let p = creating.get(spaceId);
    if (!p) {
      p = createRuntime(spaceId).finally(() => creating.delete(spaceId));
      creating.set(spaceId, p);
    }
    return p;
  };

  const existing = async (spaceId: string): Promise<SpaceRuntime | undefined> =>
    ready.get(spaceId) ?? (await creating.get(spaceId)?.catch(() => undefined));

  async function writeRadio(rt: SpaceRuntime, update: () => Promise<void>) {
    const task = (rt.radioWrite ?? Promise.resolve()).catch(() => {}).then(update);
    rt.radioWrite = task;
    try {
      await task;
    } finally {
      if (rt.radioWrite === task) delete rt.radioWrite;
    }
  }
  const refreshRadio = (rt: SpaceRuntime) =>
    writeRadio(rt, async () => {
      const result = await refreshCoffeeRadioPlaylist({ db }, rt.spaceId, now);
      if (!result) return;
      const { radio } = result;
      const item = rt.sim.itemOf(radio.spaceItemId);
      const state = radio.state;
      if (item?.state?.function !== "radio" || state?.function !== "radio") return;
      if (item.state.playlistRevision === state.playlistRevision && item.state.playing === state.playing)
        return;
      item.state = state;
      const t = now();
      emit(
        rt,
        {
          facts: [],
          out: [
            {
              to: { kind: "space" },
              message: {
                type: "item:state_changed",
                spaceItemId: radio.spaceItemId,
                state,
                byUserId: null,
                t,
              },
            },
          ],
        },
        t,
      );
    });

  let expireAt = 0;
  const histories = NPC_PROFILES.map(({ key }) => createNpcHistory(db, key, now));
  const tick = (at: number) => {
    if (d.npcSpaces?.size && at >= expireAt) {
      expireAt = at + 60000;
      for (const history of histories)
        void history.expire().catch(() => log.warn("NPC history expiry failed"));
    }
    for (const rt of ready.values()) {
      try {
        emit(rt, rt.sim.tick(at), at);
        if (rt.conns.size) for (const resident of rt.residents.values()) resident.step();
        const state = rt.radioId ? rt.sim.itemOf(rt.radioId)?.state : null;
        if (
          state?.function === "radio" &&
          state.endsAt !== undefined &&
          at >= state.endsAt &&
          !rt.expiringRadio
        ) {
          rt.expiringRadio = true;
          void refreshRadio(rt)
            .catch((err) => log.error("Could not stop radio", err))
            .finally(() => {
              rt.expiringRadio = false;
            });
        }
      } catch (err) {
        log.error(`tick failed for space ${rt.spaceId}`, err);
      }
    }
  };

  const disposeIdle = (at: number) => {
    for (const [spaceId, rt] of ready) {
      if (
        rt.sim.avatarCount > rt.residents.size ||
        rt.sim.hasAnyActiveFocus() ||
        rt.conns.size > 0 ||
        rt.pendingJoins > 0
      ) {
        rt.emptySince = null;
      } else if (rt.emptySince === null) {
        rt.emptySince = at;
      } else if (at - rt.emptySince >= SPACE_DISPOSE_GRACE_MS) {
        ready.delete(spaceId);
        log.info(`disposed idle space ${spaceId}`);
      }
    }
  };

  const leaveAll = (at: number) => {
    for (const rt of ready.values()) {
      for (const userId of rt.known) emit(rt, rt.sim.leave(userId, at), at);
    }
  };

  const topicIdle = async () => {
    await Promise.all([
      ...pendingTopics,
      ...[...ready.values()].flatMap((rt) => [...rt.residents.values()].map((resident) => resident.flush())),
    ]);
  };

  return {
    writeRadio,
    refreshRadio,
    ready,
    runtimeFor,
    existing,
    emit,
    tick,
    disposeIdle,
    leaveAll,
    topicIdle,
  };
}

export type SpaceRuntimes = ReturnType<typeof createSpaceRuntimes>;
