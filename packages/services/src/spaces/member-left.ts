import { BUS_EVENT_VERSION, type MemberLeftEvent } from "@xom/protocol/bus";
import type { z } from "zod";
import type { Deps } from "#src/shared/deps.ts";

export type MemberLeftReason = z.output<typeof MemberLeftEvent>["data"]["reason"];

export async function publishMemberLeft(
  deps: Pick<Deps, "eventBus" | "ids" | "clock">,
  spaceId: string,
  userId: string,
  reason: MemberLeftReason,
): Promise<void> {
  try {
    await deps.eventBus.publish({
      busEventId: deps.ids.uuid(),
      type: "member.left",
      v: BUS_EVENT_VERSION,
      t: deps.clock.now().getTime(),
      spaceId,
      data: { userId, reason },
    });
  } catch (err) {
    console.error(
      `[services] member.left (${reason}) for user ${userId} in space ${spaceId} was not published`,
      err,
    );
  }
}
