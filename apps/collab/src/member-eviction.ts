import type { EventBus, EventBusHandle } from "@xom/core/ports/event-bus";

export const COLLAB_GROUP_PREFIX = "collab";

export function evictMembersOnChange(
  bus: Pick<EventBus, "subscribe">,
  instance: string,
  closeUser: (spaceId: string, userId: string, reason: string) => number,
): Promise<EventBusHandle> {
  return bus.subscribe(
    {
      group: `${COLLAB_GROUP_PREFIX}:${instance}`,
      consumer: instance,
      types: ["member.left", "member.updated"],
    },
    async (event) => {
      if (event.type !== "member.left" && event.type !== "member.updated") return;
      if (!event.spaceId) return;
      closeUser(
        event.spaceId,
        event.data.userId,
        event.type === "member.left" ? event.data.reason : "role_changed",
      );
    },
  );
}
