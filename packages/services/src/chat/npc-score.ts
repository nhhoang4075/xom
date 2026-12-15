import { type Db, type DbOrTx, schema } from "@xom/db";
import { NpcMemory } from "@xom/protocol";
import { TABLE_TENNIS_WIN_SCORE } from "@xom/protocol/realtime";
import { and, eq } from "drizzle-orm";
import { requireNpcMember } from "./npc-member.ts";

const { npcMemories } = schema;

const kind = "table_tennis";

async function scoreMemory(db: DbOrTx, spaceId: string, userId: string, npcKey: string) {
  const [row] = await db
    .select({ kind: npcMemories.kind, version: npcMemories.version, data: npcMemories.data })
    .from(npcMemories)
    .where(
      and(
        eq(npcMemories.spaceId, spaceId),
        eq(npcMemories.userId, userId),
        eq(npcMemories.npcKey, npcKey),
        eq(npcMemories.kind, kind),
      ),
    );
  if (!row) return null;
  const memory = NpcMemory.parse(row);
  if (memory.kind !== kind) throw new Error("Unexpected NPC memory kind");
  return memory.data;
}

export async function readNpcScore(db: Db, spaceId: string, userId: string, npcKey: string) {
  return db.transaction(async (tx) => {
    await requireNpcMember(tx, spaceId, userId);
    const data = await scoreMemory(tx, spaceId, userId, npcKey);
    if (!data) return null;
    const { playerScore, npcScore, wins, losses } = data;
    return { playerScore, npcScore, wins, losses };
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
  await db.transaction(async (tx) => {
    await requireNpcMember(tx, spaceId, userId, "no key update");
    const last = await scoreMemory(tx, spaceId, userId, npcKey);
    if (last?.lastMatchId === matchId) return;
    const memory = NpcMemory.parse({
      kind,
      version: 1,
      data: {
        lastMatchId: matchId,
        playerScore,
        npcScore,
        wins: (last?.wins ?? 0) + Number(playerScore > npcScore),
        losses: (last?.losses ?? 0) + Number(playerScore < npcScore),
      },
    });
    await tx
      .insert(npcMemories)
      .values({ spaceId, userId, npcKey, ...memory })
      .onConflictDoUpdate({
        target: [npcMemories.spaceId, npcMemories.userId, npcMemories.npcKey, npcMemories.kind],
        set: { data: memory.data, version: memory.version },
      });
  });
}
