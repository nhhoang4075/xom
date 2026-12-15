import type { RecordingFact, SimFact } from "@xom/core/sim";
import type { Deps } from "#src/shared/deps.ts";
import { insertChatRows } from "#src/world/chat-messages.ts";
import {
  closeFocusSession,
  confirmFocusSession,
  openFocusSession,
  updateFocusRhythm,
} from "#src/world/focus-sessions.ts";
import { closeZoneVisit, openZoneVisit } from "#src/world/zone-visits.ts";

type ZoneVisitFact = Extract<SimFact, { kind: "zone_entered" | "zone_left" }>;

export interface QueuedFact {
  spaceId: string;
  fact: Exclude<SimFact, ZoneVisitFact | RecordingFact> | (ZoneVisitFact & { zoneVisitId: string });
}

export async function writeFactBatch(
  deps: Pick<Deps, "db">,
  batch: readonly QueuedFact[],
): Promise<QueuedFact[]> {
  const chatRows: { spaceId: string; message: Extract<SimFact, { kind: "chat_sent" }>["chatMessage"] }[] = [];
  for (const { spaceId, fact } of batch) {
    if (fact.kind === "chat_sent") chatRows.push({ spaceId, message: fact.chatMessage });
  }
  return deps.db.transaction(async (tx) => {
    const written: QueuedFact[] = [];
    if (chatRows.length > 0) await insertChatRows(tx, chatRows);
    for (const entry of batch) {
      const { spaceId, fact } = entry;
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
        const { opened, replaced } = await openFocusSession(tx, {
          id: fact.focusSessionId,
          userId: fact.userId,
          spaceId,
          zoneId: fact.zoneId,
          rhythm: fact.rhythm,
          rhythmAnchorAt: fact.rhythmAnchorAt,
          startedAt: new Date(fact.startedAt),
        });
        if (!opened) continue;
        if (replaced) written.push(replaced);
      } else if (fact.kind === "focus_confirmed") {
        await confirmFocusSession(tx, {
          id: fact.focusSessionId,
          lastConfirmedAt: new Date(fact.lastConfirmedAt),
        });
      } else if (fact.kind === "focus_rhythm_changed") {
        await updateFocusRhythm(tx, {
          id: fact.focusSessionId,
          spaceId,
          zoneId: fact.zoneId,
          rhythm: fact.rhythm,
          rhythmSegments: fact.rhythmSegments,
          at: new Date(fact.at),
        });
      } else if (fact.kind === "focus_ended") {
        const closed = await closeFocusSession(tx, {
          id: fact.focusSessionId,
          endedAt: new Date(fact.endedAt),
          endReason: fact.reason,
          focusedSeconds: fact.focusedSeconds,
        });
        if (!closed) continue;
      }
      written.push(entry);
    }
    return written;
  });
}
