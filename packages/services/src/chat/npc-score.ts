import { type Db, type DbOrTx, schema } from "@xom/db";
import { type GameStats, NpcMemory, NpcPreferences } from "@xom/protocol";
import { TABLE_TENNIS_WIN_SCORE } from "@xom/protocol/realtime";
import { and, eq, gt, isNull, lt } from "drizzle-orm";
import { requireNpcMember } from "./npc-member.ts";

const { npcMemories: m, meetups } = schema;
function identity(spaceId: string, userId: string, npcKey: string) {
  return and(eq(m.spaceId, spaceId), eq(m.userId, userId), eq(m.npcKey, npcKey));
}
async function save(db: DbOrTx, spaceId: string, userId: string, npcKey: string, memory: NpcMemory) {
  await db
    .insert(m)
    .values({ spaceId, userId, npcKey, ...memory })
    .onConflictDoUpdate({
      target: [m.spaceId, m.userId, m.npcKey, m.kind],
      set: { data: memory.data, version: memory.version },
    });
}
async function load(db: DbOrTx, spaceId: string, userId: string, npcKey: string) {
  const rows = await db
    .select()
    .from(m)
    .where(identity(spaceId, userId, npcKey));
  let stats: GameStats = {};
  const preferences: NpcPreferences = {};
  let legacy: GameStats["table_tennis"];
  for (const row of rows) {
    const fact = NpcMemory.parse({ kind: row.kind, version: row.version, data: row.data });
    if (fact.kind === "table_tennis") legacy = fact.data;
    else if (fact.kind === "game_stats") stats = fact.data;
    else Object.assign(preferences, fact.data);
  }
  if (legacy) {
    stats.table_tennis ??= legacy;
    await save(db, spaceId, userId, npcKey, { kind: "game_stats", version: 1, data: stats });
    await db.delete(m).where(and(identity(spaceId, userId, npcKey), eq(m.kind, "table_tennis")));
  }
  return { stats, preferences };
}
export async function readNpcFacts(db: Db, spaceId: string, userId: string, npcKey: string) {
  return db.transaction(async (tx) => {
    await requireNpcMember(tx, spaceId, userId, "no key update");
    return load(tx, spaceId, userId, npcKey);
  });
}
export async function readNpcScore(db: Db, spaceId: string, userId: string, npcKey: string) {
  const data = (await readNpcFacts(db, spaceId, userId, npcKey)).stats.table_tennis;
  if (!data) return null;
  const { playerScore, npcScore, wins, losses } = data;
  return { playerScore, npcScore, wins, losses };
}
async function updateStats(
  db: Db,
  spaceId: string,
  userId: string,
  npcKey: string,
  edit: (stats: GameStats) => void,
) {
  await db.transaction(async (tx) => {
    await requireNpcMember(tx, spaceId, userId, "no key update");
    const { stats } = await load(tx, spaceId, userId, npcKey);
    edit(stats);
    await save(tx, spaceId, userId, npcKey, NpcMemory.parse({ kind: "game_stats", version: 1, data: stats }));
  });
}
export async function recordNpcScore(
  db: Db,
  spaceId: string,
  userId: string,
  matchId: string,
  playerScore: number,
  npcScore: number,
  npcKey: string,
) {
  if (Math.max(playerScore, npcScore) !== TABLE_TENNIS_WIN_SCORE || playerScore === npcScore) return;
  await updateStats(db, spaceId, userId, npcKey, (stats) => {
    const last = stats.table_tennis;
    if (last?.lastMatchId === matchId) return;
    stats.table_tennis = {
      lastMatchId: matchId,
      playerScore,
      npcScore,
      wins: (last?.wins ?? 0) + Number(playerScore > npcScore),
      losses: (last?.losses ?? 0) + Number(playerScore < npcScore),
    };
  });
}
export async function recordNpcQuiz(db: Db, spaceId: string, userId: string, npcKey: string, score: number) {
  await updateStats(db, spaceId, userId, npcKey, (stats) => {
    const last = stats.quiz;
    stats.quiz = {
      gamesPlayed: (last?.gamesPlayed ?? 0) + 1,
      bestScore: Math.max(last?.bestScore ?? 0, score),
      totalCorrect: (last?.totalCorrect ?? 0) + score,
    };
  });
}
export async function rememberNpcPreferences(
  db: Db,
  spaceId: string,
  userId: string,
  npcKey: string,
  input: unknown,
) {
  const patch = NpcPreferences.parse(input);
  await db.transaction(async (tx) => {
    await requireNpcMember(tx, spaceId, userId, "no key update");
    const { preferences } = await load(tx, spaceId, userId, npcKey);
    const { address, ...event } = { ...preferences, ...patch };
    if (patch.address)
      await save(tx, spaceId, userId, npcKey, {
        kind: "personal_preferences",
        version: 1,
        data: { address },
      });
    if (npcKey === "an" && Object.keys(event).length)
      await save(tx, spaceId, userId, npcKey, { kind: "event_preferences", version: 1, data: event });
  });
}
export async function reservedNpcRooms(db: Db, spaceId: string, userId: string, from: Date, to: Date) {
  await requireNpcMember(db, spaceId, userId);
  const rows = await db
    .selectDistinct({ id: meetups.zoneId })
    .from(meetups)
    .where(
      and(
        eq(meetups.spaceId, spaceId),
        eq(meetups.reserveZone, true),
        isNull(meetups.cancelledAt),
        lt(meetups.startsAt, to),
        gt(meetups.endsAt, from),
      ),
    );
  return new Set(rows.map((row) => row.id));
}
