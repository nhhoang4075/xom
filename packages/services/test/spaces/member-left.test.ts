import { describe, expect, spyOn, test } from "bun:test";
import { type BusEvent, MemberLeftEvent } from "@xom/protocol/bus";
import { createSpace, getRole, removeMember } from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { deps, signUp, codeOf } = useServices("member_left");

async function fixture() {
  const owner = (await signUp("owner")).user.id;
  const member = (await signUp("member")).user.id;
  const guest = (await signUp("guest")).user.id;
  const space = await createSpace(deps, owner, {
    name: "Xóm rời đi",
    templateKey: "team_office",
    visibility: "private",
    description: "",
  });
  await deps.db.insert(schema.spaceMembers).values([
    { spaceId: space.spaceId, userId: member, role: "member" },
    { spaceId: space.spaceId, userId: guest, role: "guest" },
  ]);
  return { owner, member, guest, spaceId: space.spaceId };
}

function recordingBus(onPublish?: (event: BusEvent) => Promise<void>) {
  const events: BusEvent[] = [];
  return {
    events,
    eventBus: {
      subscribe: deps.eventBus.subscribe.bind(deps.eventBus),
      publish: async (event: BusEvent) => {
        events.push(event);
        await onPublish?.(event);
      },
    },
  };
}

describe("F-ADM-05 removeMember publishes member.left", () => {
  test("a kick publishes reason removed and a leave publishes reason left, after the row is gone", async () => {
    const f = await fixture();
    const bus = recordingBus(async (event) => {
      expect(await getRole(deps, f.spaceId, MemberLeftEvent.parse(event).data.userId)).toBeNull();
    });
    await removeMember({ ...deps, eventBus: bus.eventBus }, f.owner, f.spaceId, f.member);
    await removeMember({ ...deps, eventBus: bus.eventBus }, f.guest, f.spaceId, f.guest);
    const parsed = bus.events.map((event) => MemberLeftEvent.parse(event));
    expect(parsed.map((event) => [event.spaceId, event.data])).toEqual([
      [f.spaceId, { userId: f.member, reason: "removed" }],
      [f.spaceId, { userId: f.guest, reason: "left" }],
    ]);
  });

  test("a refused removal publishes nothing", async () => {
    const f = await fixture();
    const bus = recordingBus();
    expect(
      await codeOf(removeMember({ ...deps, eventBus: bus.eventBus }, f.guest, f.spaceId, f.member)),
    ).toBe("forbidden");
    expect(await codeOf(removeMember({ ...deps, eventBus: bus.eventBus }, f.owner, f.spaceId, f.owner))).toBe(
      "conflict",
    );
    expect(bus.events).toHaveLength(0);
  });

  test("a bus failure after the removal is logged and the removal still succeeds", async () => {
    const f = await fixture();
    const bus = recordingBus(async () => {
      throw new Error("bus unavailable");
    });
    const logged = spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(
        await codeOf(removeMember({ ...deps, eventBus: bus.eventBus }, f.owner, f.spaceId, f.member)),
      ).toBe("no error");
      expect(logged).toHaveBeenCalledTimes(1);
    } finally {
      logged.mockRestore();
    }
    expect(await getRole(deps, f.spaceId, f.member)).toBeNull();
    expect(bus.events).toHaveLength(1);
  });
});
