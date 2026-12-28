import type { EventBus, EventBusHandle } from "@xom/core/ports/event-bus";

export const COLLAB_GROUP_PREFIX = "collab";

export function evictMembersOnChange(
  bus: Pick<EventBus, "subscribe">,
  instance: string,
  closeUser: (spaceId: string, userId: string, reason: string) => number,
  closeSpace: (spaceId: string, reason: string) => number,
  closeMinutes: (spaceId: string, meetupId: string, reason: string) => number,
): Promise<EventBusHandle> {
  return bus.subscribe(
    {
      group: `${COLLAB_GROUP_PREFIX}:${instance}`,
      consumer: instance,
      types: ["member.left", "member.updated", "space.deleted", "meetup.updated"],
    },
    async (event) => {
      if (!event.spaceId) return;
      if (event.type === "space.deleted") {
        closeSpace(event.spaceId, "space_deleted");
        return;
      }
      if (event.type === "meetup.updated") {
        closeMinutes(event.spaceId, event.data.meetupId, "meetup_updated");
        return;
      }
      if (event.type !== "member.left" && event.type !== "member.updated") return;
      closeUser(
        event.spaceId,
        event.data.userId,
        event.type === "member.left" ? event.data.reason : "role_changed",
      );
    },
  );
}
