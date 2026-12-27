import { describe, expect, test } from "bun:test";
import type { BusEvent } from "@xom/protocol/bus";
import { and, eq } from "drizzle-orm";
import { createSpace, getUserSettings, notifyFocusCheck, updateUserSettings } from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { notifications } = schema;
const { deps, signUp } = useServices("focus_check");

async function focusing(name: string) {
  const userId = (await signUp(name)).user.id;
  const { spaceId } = await createSpace(deps, userId, {
    name: "Xóm",
    description: "",
    templateKey: "team_office",
    visibility: "private",
  });
  return { userId, spaceId };
}

function requested(userId: string, spaceId: string, deadline: number) {
  return {
    busEventId: deps.ids.uuid(),
    type: "focus.check_requested",
    v: 1,
    t: deps.clock.now().getTime(),
    spaceId,
    data: { focusSessionId: deps.ids.uuid(), userId, checkId: deps.ids.uuid(), deadline },
  } satisfies BusEvent;
}

function written(userId: string) {
  return deps.db
    .select()
    .from(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.kind, "focus_check")));
}

describe("focus check notification", () => {
  test("writes one notification per check, also on redelivery", async () => {
    const { userId, spaceId } = await focusing("checkone");
    const event = requested(userId, spaceId, deps.clock.now().getTime() + 600_000);

    await notifyFocusCheck(deps, event);
    await notifyFocusCheck(deps, event);

    const rows = await written(userId);
    expect(rows.map((row) => row.payload)).toEqual([
      {
        focusSessionId: event.data.focusSessionId,
        checkId: event.data.checkId,
        deadline: event.data.deadline,
        spaceId,
      },
    ]);
  });

  test("writes nothing once the deadline has passed", async () => {
    const { userId, spaceId } = await focusing("checklate");

    await notifyFocusCheck(deps, requested(userId, spaceId, deps.clock.now().getTime()));

    expect(await written(userId)).toEqual([]);
  });

  test("with in-app off asks for a push only", async () => {
    const { userId, spaceId } = await focusing("checkpush");
    const { revision } = await getUserSettings(deps, userId);
    await updateUserSettings(deps, userId, {
      revision,
      notifications: { focus_check: { in_app: false } },
    });
    const published: BusEvent[] = [];
    const eventBus = {
      ...deps.eventBus,
      publish: async (event: BusEvent) => {
        published.push(event);
      },
    };
    const event = requested(userId, spaceId, deps.clock.now().getTime() + 600_000);

    await notifyFocusCheck({ ...deps, eventBus }, event);

    expect(await written(userId)).toEqual([]);
    expect(published.map((e) => e.type)).toEqual(["notification.push_requested"]);
    expect(published[0]?.data).toMatchObject({
      pushDeliveryId: `focus_check:${event.data.checkId}`,
      userId,
      kind: "focus_check",
    });
  });
});
