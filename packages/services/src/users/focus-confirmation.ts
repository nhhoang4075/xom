import { schema } from "@xom/db";
import type { FocusConfirmRequest } from "@xom/protocol";
import { BUS_EVENT_VERSION } from "@xom/protocol/bus";
import { and, eq } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";
import { notFound } from "#src/shared/errors.ts";

const { focusSessions } = schema;

export async function submitFocusConfirmation(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  userId: string,
  input: FocusConfirmRequest,
): Promise<void> {
  const [session] = await deps.db
    .select({ id: focusSessions.id })
    .from(focusSessions)
    .where(and(eq(focusSessions.id, input.focusSessionId), eq(focusSessions.userId, userId)));
  if (!session) throw notFound("Focus session not found.");
  await deps.eventBus.publish(
    {
      busEventId: deps.ids.uuid(),
      type: "focus.confirmed",
      v: BUS_EVENT_VERSION,
      t: deps.clock.now().getTime(),
      spaceId: null,
      data: { focusSessionId: session.id, checkId: input.checkId, userId },
    },
    {
      deduplicate: true,
      deduplicationKey: `focus-confirm:${session.id}:${input.checkId}`,
    },
  );
}
