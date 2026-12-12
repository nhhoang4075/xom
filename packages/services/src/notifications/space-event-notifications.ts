import { schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { and, eq, inArray, lte } from "drizzle-orm";
import { writeNotification } from "#src/notifications/write-notification.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError } from "#src/shared/errors.ts";
import { getMemberSettings } from "#src/spaces/spaces.ts";
import { getUserSettings } from "#src/users/settings.ts";
import { currentMembers } from "#src/world/members.ts";

const { quests, questParticipants, spaceMembers, users } = schema;
const DAY_MS = 24 * 60 * 60 * 1000;
const VOTE_MINIMUM_ACCOUNT_AGE_MS = 3 * DAY_MS;

type SpaceNotificationBusEvent = Extract<
  BusEvent,
  {
    type: "member.joined" | "reward.granted" | "quest.progressed" | "area.unlocked" | "vote.opened";
  }
>;
type SpaceNotificationDeps = Pick<Deps, "db" | "clock" | "ids" | "eventBus">;

async function notifyRecipients(
  deps: SpaceNotificationDeps,
  event: SpaceNotificationBusEvent,
  input: {
    userIds: readonly string[];
    kind: "member_joined" | "reward_granted" | "quest_completed" | "area_unlocked" | "vote_opened";
    spaceId: string | null;
    data: Record<string, unknown>;
    actorId?: string;
  },
): Promise<void> {
  const recipientIds = [...new Set(input.userIds)].filter((userId) => userId !== input.actorId);
  if (recipientIds.length === 0) return;

  const members = input.spaceId ? await currentMembers({ db: deps.db }, input.spaceId, recipientIds) : null;
  for (const userId of recipientIds) {
    if (input.spaceId && !members?.has(userId)) continue;
    try {
      const [userSettings, memberSettings] = await Promise.all([
        getUserSettings({ db: deps.db }, userId),
        input.spaceId ? getMemberSettings({ db: deps.db }, input.spaceId, userId) : Promise.resolve(null),
      ]);
      if (!userSettings.notifications[input.kind].in_app || memberSettings?.muteSpace) continue;
    } catch (error) {
      if (error instanceof AppError && error.code === "not_found") continue;
      throw error;
    }

    await writeNotification(deps, {
      userId,
      kind: input.kind,
      spaceId: input.spaceId,
      data: input.data,
      dedupeKey: `notification:${event.busEventId}:${input.kind}:${userId}`,
    });
  }
}

async function notifyMemberJoined(
  deps: SpaceNotificationDeps,
  event: Extract<SpaceNotificationBusEvent, { type: "member.joined" }>,
): Promise<void> {
  if (!event.spaceId) throw new Error("member.joined requires spaceId for notifications");
  const admins = await deps.db
    .select({ userId: spaceMembers.userId })
    .from(spaceMembers)
    .where(and(eq(spaceMembers.spaceId, event.spaceId), inArray(spaceMembers.role, ["owner", "admin"])));
  await notifyRecipients(deps, event, {
    userIds: admins.map((member) => member.userId),
    kind: "member_joined",
    spaceId: event.spaceId,
    data: { actorId: event.data.userId, spaceId: event.spaceId },
    actorId: event.data.userId,
  });
}

async function notifyRewardGranted(
  deps: SpaceNotificationDeps,
  event: Extract<SpaceNotificationBusEvent, { type: "reward.granted" }>,
): Promise<void> {
  await notifyRecipients(deps, event, {
    userIds: [event.data.userId],
    kind: "reward_granted",
    spaceId: event.spaceId,
    data: {
      coins: event.data.coins,
      xp: event.data.xp,
      reason: event.data.reason,
      spaceId: event.spaceId,
    },
  });
}

async function notifyQuestProgressed(
  deps: SpaceNotificationDeps,
  event: Extract<SpaceNotificationBusEvent, { type: "quest.progressed" }>,
): Promise<void> {
  if (!event.data.completed) return;
  const [quest] = await deps.db
    .select({ id: quests.id, scope: quests.scope, spaceId: quests.spaceId, userId: quests.userId })
    .from(quests)
    .where(eq(quests.id, event.data.questId))
    .limit(1);
  if (!quest) return;
  if (quest.scope !== event.data.scope) throw new Error("quest.progressed scope does not match the quest");

  let userIds: string[];
  let spaceId: string | null;
  if (quest.scope === "user") {
    if (!quest.userId || quest.spaceId) throw new Error("User quest has invalid ownership fields");
    if (event.spaceId) throw new Error("User quest progress must not include spaceId");
    userIds = [quest.userId];
    spaceId = null;
  } else {
    if (!quest.spaceId || quest.userId || event.spaceId !== quest.spaceId)
      throw new Error("Space quest progress does not match its xóm");
    const participants = await deps.db
      .select({ userId: questParticipants.userId })
      .from(questParticipants)
      .where(eq(questParticipants.questId, quest.id));
    userIds = participants.map((participant) => participant.userId);
    spaceId = quest.spaceId;
  }

  await notifyRecipients(deps, event, {
    userIds,
    kind: "quest_completed",
    spaceId,
    data: { questId: event.data.questId, scope: event.data.scope, spaceId },
  });
}

async function notifyAreaUnlocked(
  deps: SpaceNotificationDeps,
  event: Extract<SpaceNotificationBusEvent, { type: "area.unlocked" }>,
): Promise<void> {
  if (!event.spaceId) throw new Error("area.unlocked requires spaceId for notifications");
  const members = await deps.db
    .select({ userId: spaceMembers.userId })
    .from(spaceMembers)
    .where(eq(spaceMembers.spaceId, event.spaceId));
  await notifyRecipients(deps, event, {
    userIds: members.map((member) => member.userId),
    kind: "area_unlocked",
    spaceId: event.spaceId,
    data: { areaKey: event.data.areaKey, questId: event.data.questId, spaceId: event.spaceId },
  });
}

async function notifyVoteOpened(
  deps: SpaceNotificationDeps,
  event: Extract<SpaceNotificationBusEvent, { type: "vote.opened" }>,
): Promise<void> {
  if (!event.spaceId) throw new Error("vote.opened requires spaceId for notifications");
  const openedAt = new Date(event.t);
  const accountAgeCutoff = new Date(event.t - VOTE_MINIMUM_ACCOUNT_AGE_MS);
  const eligibleMembers = await deps.db
    .select({ userId: spaceMembers.userId })
    .from(spaceMembers)
    .innerJoin(users, eq(users.id, spaceMembers.userId))
    .where(
      and(
        eq(spaceMembers.spaceId, event.spaceId),
        inArray(spaceMembers.role, ["owner", "admin", "member"]),
        lte(spaceMembers.createdAt, openedAt),
        lte(users.createdAt, accountAgeCutoff),
      ),
    );
  await notifyRecipients(deps, event, {
    userIds: eligibleMembers.map((member) => member.userId),
    kind: "vote_opened",
    spaceId: event.spaceId,
    data: {
      actorId: event.data.createdBy,
      itemKey: event.data.itemKey,
      price: event.data.price,
      spaceId: event.spaceId,
      voteId: event.data.voteId,
    },
    actorId: event.data.createdBy,
  });
}

export async function notifySpaceEventNotification(
  deps: SpaceNotificationDeps,
  event: SpaceNotificationBusEvent,
): Promise<void> {
  switch (event.type) {
    case "member.joined":
      await notifyMemberJoined(deps, event);
      return;
    case "reward.granted":
      await notifyRewardGranted(deps, event);
      return;
    case "quest.progressed":
      await notifyQuestProgressed(deps, event);
      return;
    case "area.unlocked":
      await notifyAreaUnlocked(deps, event);
      return;
    case "vote.opened":
      await notifyVoteOpened(deps, event);
      return;
  }
}
