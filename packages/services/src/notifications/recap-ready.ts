import { RECAP } from "@xom/core/rules";
import type { RecapSource } from "@xom/protocol";
import { BUS_EVENT_VERSION } from "@xom/protocol/bus";
import { writeNotification } from "#src/notifications/write-notification.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError } from "#src/shared/errors.ts";
import { findRecapPost } from "#src/social/recap-drafts.ts";
import { findRecapSession, seesRecapMeetup } from "#src/social/recap-sessions.ts";
import { getMemberSettings } from "#src/spaces/spaces.ts";
import { getUserSettings } from "#src/users/settings.ts";
import { currentMembers } from "#src/world/members.ts";

type RecapDeps = Pick<Deps, "db" | "clock" | "ids" | "eventBus">;

async function channelsFor(deps: Pick<Deps, "db">, spaceId: string, userId: string) {
  try {
    const [userSettings, memberSettings] = await Promise.all([
      getUserSettings(deps, userId),
      getMemberSettings(deps, spaceId, userId),
    ]);
    return memberSettings.muteSpace ? null : userSettings.notifications.recap_ready;
  } catch (error) {
    if (error instanceof AppError && error.code === "not_found") return null;
    throw error;
  }
}

export async function notifyRecapReady(deps: RecapDeps, source: RecapSource): Promise<void> {
  const session = await findRecapSession(deps, source);
  const now = deps.clock.now().getTime();
  if (!session || now - session.endedAt.getTime() > RECAP.draftWindowMs) return;
  if (await findRecapPost(deps, source)) return;

  const { spaceId, title, attendeeIds, meetupId } = session;
  const members = await currentMembers(deps, spaceId, attendeeIds);
  const kind = "recap_ready";
  const data = { spaceId, sourceKind: source.kind, sourceId: source.id, title };
  for (const userId of attendeeIds) {
    const role = members.get(userId);
    if (!role || role === "guest" || !(await seesRecapMeetup(deps, userId, meetupId))) continue;
    const channels = await channelsFor(deps, spaceId, userId);
    const dedupeKey = `${kind}:${source.kind}:${source.id}:${userId}`;
    if (channels?.in_app) {
      await writeNotification(deps, { userId, kind, spaceId, data, dedupeKey });
    } else if (channels?.push) {
      await deps.eventBus.publish(
        {
          busEventId: deps.ids.uuid(),
          type: "notification.push_requested",
          v: BUS_EVENT_VERSION,
          t: now,
          spaceId,
          data: { pushDeliveryId: dedupeKey, userId, kind, data },
        },
        { deduplicate: true, deduplicationKey: dedupeKey },
      );
    }
  }
}
