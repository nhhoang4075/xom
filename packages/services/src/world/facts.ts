/** Ghi một lô fact của `SpaceSim` vào `chat_messages` và `zone_visits` trong một transaction. */
import type { SimFact } from "@xom/core/sim";
import type { Deps } from "#src/shared/deps.ts";
import { chatRow, insertChatRows } from "#src/world/chat-messages.ts";
import { closeZoneVisit, openZoneVisit } from "#src/world/zone-visits.ts";

/** Một sự kiện (fact) của `SpaceSim` đang chờ ghi DB, kèm xóm sinh ra nó. */
export interface QueuedFact {
  spaceId: string;
  fact: SimFact;
}

/** Ghi lô fact trong một transaction: tin chat trước, rồi vào/ra zone theo thứ tự; `newId` sinh id cho lượt vào zone. */
export async function writeFactBatch(
  deps: Pick<Deps, "db">,
  newId: () => string,
  batch: readonly QueuedFact[],
): Promise<void> {
  const chatRows: ReturnType<typeof chatRow>[] = [];
  for (const { spaceId, fact } of batch) {
    if (fact.kind === "chat_sent") chatRows.push(chatRow(spaceId, fact.chatMessage));
  }
  await deps.db.transaction(async (tx) => {
    if (chatRows.length > 0) await insertChatRows(tx, chatRows);
    for (const { spaceId, fact } of batch) {
      if (fact.kind === "zone_entered") {
        await openZoneVisit(tx, {
          id: newId(),
          spaceId,
          zoneId: fact.zoneId,
          userId: fact.userId,
          at: new Date(fact.t),
        });
      } else if (fact.kind === "zone_left") {
        await closeZoneVisit(tx, {
          spaceId,
          zoneId: fact.zoneId,
          userId: fact.userId,
          at: new Date(fact.t),
        });
      }
    }
  });
}
