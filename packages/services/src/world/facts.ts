import type { SimFact } from "@xom/core/sim";
import { schema } from "@xom/db";
import { and, eq, isNull } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";
import { chatRow, insertChatRows } from "#src/world/chat-messages.ts";
import { closeFocusSession, confirmFocusSession, openFocusSession } from "#src/world/focus-sessions.ts";
import { closeZoneVisit, openZoneVisit } from "#src/world/zone-visits.ts";

type ZoneVisitFact = Extract<SimFact, { kind: "zone_entered" | "zone_left" }>;

export interface QueuedFact {
  spaceId: string;
  fact: Exclude<SimFact, ZoneVisitFact> | (ZoneVisitFact & { zoneVisitId: string });
}

export async function writeFactBatch(deps: Pick<Deps, "db">, batch: readonly QueuedFact[]): Promise<void> {
  const chatRows: ReturnType<typeof chatRow>[] = [];
  for (const { spaceId, fact } of batch) {
    if (fact.kind === "chat_sent") chatRows.push(chatRow(spaceId, fact.chatMessage));
  }
  await deps.db.transaction(async (tx) => {
    if (chatRows.length > 0) await insertChatRows(tx, chatRows);
    for (const { spaceId, fact } of batch) {
      if (fact.kind === "zone_entered") {
        await openZoneVisit(tx, {
          id: fact.zoneVisitId,
          spaceId,
          zoneId: fact.zoneId,
          userId: fact.userId,
          at: new Date(fact.t),
        });
      } else if (fact.kind === "zone_left") {
        await closeZoneVisit(tx, {
          id: fact.zoneVisitId,
          spaceId,
          zoneId: fact.zoneId,
          userId: fact.userId,
          at: new Date(fact.t),
        });
      } else if (fact.kind === "focus_started") {
        await openFocusSession(tx, {
          id: fact.focusSessionId,
          userId: fact.userId,
          spaceId,
          zoneId: fact.zoneId,
          rhythm: fact.rhythm,
          startedAt: new Date(fact.startedAt),
        });
      } else if (fact.kind === "focus_confirmed") {
        await confirmFocusSession(tx, {
          id: fact.focusSessionId,
          lastConfirmedAt: new Date(fact.lastConfirmedAt),
        });
      } else if (fact.kind === "focus_rhythm_changed") {
        await tx
          .update(schema.focusSessions)
          .set({
            spaceId,
            zoneId: fact.zoneId,
            rhythm: fact.rhythm,
            updatedAt: new Date(fact.at),
          })
          .where(and(eq(schema.focusSessions.id, fact.focusSessionId), isNull(schema.focusSessions.endedAt)));
      } else if (fact.kind === "focus_ended") {
        await closeFocusSession(tx, {
          id: fact.focusSessionId,
          endedAt: new Date(fact.endedAt),
          endReason: fact.reason,
          focusedSeconds: fact.focusedSeconds,
        });
      }
    }
  });
}
