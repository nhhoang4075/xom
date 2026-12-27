import { schema } from "@xom/db";
import { BUS_EVENT_VERSION, type BusEvent } from "@xom/protocol/bus";
import { and, eq, isNull } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";
import { AppError } from "#src/shared/errors.ts";
import { getMemberSettings } from "#src/spaces/spaces.ts";
import { getUserSettings } from "#src/users/settings.ts";
import { currentMembers } from "#src/world/members.ts";

const { meetupRsvps, meetups, notifications, posts } = schema;

type FollowCreatedBusEvent = Extract<BusEvent, { type: "follow.created" }>;
type ThanksSentBusEvent = Extract<BusEvent, { type: "thanks.sent" }>;
type MeetupInviteBusEvent = Extract<BusEvent, { type: "meetup.created" | "meetup.updated" }>;
type CommentCreatedBusEvent = Extract<BusEvent, { type: "comment.created" }>;
type ReactionAddedBusEvent = Extract<BusEvent, { type: "reaction.added" }>;
type MeetupNotificationKind = "meetup_invited" | "meetup_commented";
type PostNotificationKind = "post_commented" | "post_reacted";
type SocialNotificationKind = "followed" | "thanks_received" | MeetupNotificationKind | PostNotificationKind;

async function createNotification(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  input: {
    userId: string;
    kind: SocialNotificationKind;
    spaceId: string | null;
    data: Record<string, unknown>;
    dedupeKey: string;
    channels: { in_app: boolean; push: boolean };
  },
): Promise<void> {
  if (!input.channels.in_app) {
    if (!input.channels.push) return;
    await deps.eventBus.publish({
      busEventId: deps.ids.uuid(),
      type: "notification.push_requested",
      v: BUS_EVENT_VERSION,
      t: deps.clock.now().getTime(),
      spaceId: input.spaceId,
      data: { pushDeliveryId: input.dedupeKey, userId: input.userId, kind: input.kind, data: input.data },
    });
    return;
  }

  const [notification] = await deps.db
    .insert(notifications)
    .values({
      userId: input.userId,
      kind: input.kind,
      spaceId: input.spaceId,
      payload: input.data,
      dedupeKey: input.dedupeKey,
    })
    .onConflictDoNothing({ target: notifications.dedupeKey })
    .returning({ notificationId: notifications.id });
  if (!notification) return;

  await deps.eventBus.publish({
    busEventId: deps.ids.uuid(),
    type: "notification.created",
    v: BUS_EVENT_VERSION,
    t: deps.clock.now().getTime(),
    spaceId: input.spaceId,
    data: {
      notificationId: notification.notificationId,
      userId: input.userId,
      kind: input.kind,
      data: input.data,
    },
  });
}

async function getUserSettingsOrNull(deps: Pick<Deps, "db">, userId: string) {
  try {
    return await getUserSettings(deps, userId);
  } catch (error) {
    if (error instanceof AppError && error.code === "not_found") return null;
    throw error;
  }
}

export async function notifyFollowed(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  event: FollowCreatedBusEvent,
): Promise<void> {
  const { followerId, targetId, targetKind } = event.data;
  if (targetKind !== "user" || followerId === targetId) return;

  const userSettings = await getUserSettingsOrNull(deps, targetId);
  if (!userSettings) return;

  await createNotification(deps, {
    userId: targetId,
    kind: "followed",
    spaceId: null,
    data: { followerId, actorId: followerId },
    dedupeKey: `followed:${followerId}:${targetId}`,
    channels: userSettings.notifications.followed,
  });
}

export async function notifyThanksReceived(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  event: ThanksSentBusEvent,
): Promise<void> {
  const { fromUserId, thanksId, toUserId } = event.data;
  if (fromUserId === toUserId) return;

  if (event.spaceId) {
    const members = await currentMembers({ db: deps.db }, event.spaceId, [toUserId]);
    if (!members.has(toUserId)) return;

    try {
      const memberSettings = await getMemberSettings({ db: deps.db }, event.spaceId, toUserId);
      if (memberSettings.muteSpace) return;
    } catch (error) {
      if (error instanceof AppError && error.code === "not_found") return;
      throw error;
    }
  }

  const userSettings = await getUserSettingsOrNull(deps, toUserId);
  if (!userSettings) return;

  await createNotification(deps, {
    userId: toUserId,
    kind: "thanks_received",
    spaceId: event.spaceId,
    data: { thanksId, actorId: fromUserId },
    dedupeKey: `thanks_received:${thanksId}:${toUserId}`,
    channels: userSettings.notifications.thanks_received,
  });
}

async function getOpenMeetup(deps: Pick<Deps, "db">, meetupId: string) {
  const [meetup] = await deps.db
    .select({ hostId: meetups.hostId, spaceId: meetups.spaceId })
    .from(meetups)
    .where(and(eq(meetups.id, meetupId), isNull(meetups.cancelledAt)));
  return meetup;
}

async function notifyMeetupRecipient(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  input: {
    userId: string;
    kind: MeetupNotificationKind;
    spaceId: string;
    meetupId: string;
    actorId: string;
    dedupeKey: string;
  },
): Promise<void> {
  const { actorId, meetupId, spaceId, userId, kind, dedupeKey } = input;
  if (userId === actorId) return;
  const members = await currentMembers({ db: deps.db }, spaceId, [userId]);
  if (!members.has(userId)) return;
  try {
    const memberSettings = await getMemberSettings({ db: deps.db }, spaceId, userId);
    if (memberSettings.muteSpace) return;
  } catch (error) {
    if (error instanceof AppError && error.code === "not_found") return;
    throw error;
  }
  const userSettings = await getUserSettingsOrNull(deps, userId);
  if (!userSettings) return;

  await createNotification(deps, {
    userId,
    kind,
    spaceId,
    data: { actorId, meetupId },
    dedupeKey,
    channels: userSettings.notifications[kind],
  });
}

export async function notifyMeetupInvited(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  event: MeetupInviteBusEvent,
): Promise<void> {
  const { meetupId } = event.data;
  const meetup = await getOpenMeetup(deps, meetupId);
  if (!meetup) return;
  const invitees = await deps.db
    .select({ userId: meetupRsvps.userId })
    .from(meetupRsvps)
    .where(and(eq(meetupRsvps.meetupId, meetupId), eq(meetupRsvps.invited, true)));
  for (const { userId } of invitees) {
    await notifyMeetupRecipient(deps, {
      userId,
      kind: "meetup_invited",
      spaceId: meetup.spaceId,
      meetupId,
      actorId: meetup.hostId,
      dedupeKey: `meetup_invited:${meetupId}:${userId}`,
    });
  }
}

export async function notifyMeetupCommented(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  event: CommentCreatedBusEvent,
): Promise<void> {
  const { authorId, commentId, targetId, targetKind } = event.data;
  if (targetKind !== "meetup") return;
  const meetup = await getOpenMeetup(deps, targetId);
  if (!meetup) return;
  await notifyMeetupRecipient(deps, {
    userId: meetup.hostId,
    kind: "meetup_commented",
    spaceId: meetup.spaceId,
    meetupId: targetId,
    actorId: authorId,
    dedupeKey: `meetup_commented:${commentId}:${meetup.hostId}`,
  });
}

async function notifyPostAuthor(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  input: {
    kind: PostNotificationKind;
    actorId: string;
    postId: string;
    dedupeKey: (userId: string) => string;
  },
): Promise<void> {
  const [post] = await deps.db
    .select({ authorId: posts.authorId, spaceId: posts.spaceId })
    .from(posts)
    .where(and(eq(posts.id, input.postId), isNull(posts.deletedAt)));
  if (!post || post.authorId === input.actorId) return;
  const { authorId, spaceId } = post;

  if (spaceId) {
    const members = await currentMembers({ db: deps.db }, spaceId, [authorId]);
    if (!members.has(authorId)) return;
    try {
      const memberSettings = await getMemberSettings({ db: deps.db }, spaceId, authorId);
      if (memberSettings.muteSpace) return;
    } catch (error) {
      if (error instanceof AppError && error.code === "not_found") return;
      throw error;
    }
  }

  const userSettings = await getUserSettingsOrNull(deps, authorId);
  if (!userSettings) return;

  await createNotification(deps, {
    userId: authorId,
    kind: input.kind,
    spaceId,
    data: { actorId: input.actorId, postId: input.postId },
    dedupeKey: input.dedupeKey(authorId),
    channels: userSettings.notifications[input.kind],
  });
}

export async function notifyPostCommented(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  event: CommentCreatedBusEvent,
): Promise<void> {
  const { authorId, commentId, targetId, targetKind } = event.data;
  if (targetKind !== "post") return;
  await notifyPostAuthor(deps, {
    kind: "post_commented",
    actorId: authorId,
    postId: targetId,
    dedupeKey: (userId) => `post_commented:${commentId}:${userId}`,
  });
}

export async function notifyPostReacted(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  event: ReactionAddedBusEvent,
): Promise<void> {
  const { userId: actorId, targetId, targetKind } = event.data;
  if (targetKind !== "post") return;
  await notifyPostAuthor(deps, {
    kind: "post_reacted",
    actorId,
    postId: targetId,
    dedupeKey: (userId) => `post_reacted:${targetId}:${actorId}:${userId}`,
  });
}
