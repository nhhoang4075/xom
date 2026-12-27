import { BUS_EVENT_VERSION, type BusEvent } from "@xom/protocol/bus";
import { writeNotification } from "#src/notifications/write-notification.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError } from "#src/shared/errors.ts";
import { getMemberSettings } from "#src/spaces/spaces.ts";
import { getUserSettings } from "#src/users/settings.ts";

type FocusCheckRequestedBusEvent = Extract<BusEvent, { type: "focus.check_requested" }>;

export async function notifyFocusCheck(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  event: FocusCheckRequestedBusEvent,
): Promise<void> {
  const { focusSessionId, userId, checkId, deadline } = event.data;
  const spaceId = event.spaceId;
  if (!spaceId) throw new Error("focus.check_requested requires spaceId");
  if (deps.clock.now().getTime() >= deadline) return;

  let userSettings: Awaited<ReturnType<typeof getUserSettings>>;
  let memberSettings: Awaited<ReturnType<typeof getMemberSettings>>;
  try {
    [userSettings, memberSettings] = await Promise.all([
      getUserSettings({ db: deps.db }, userId),
      getMemberSettings({ db: deps.db }, spaceId, userId),
    ]);
  } catch (error) {
    if (error instanceof AppError && error.code === "not_found") return;
    throw error;
  }
  if (memberSettings.muteSpace) return;

  const data = { focusSessionId, checkId, deadline, spaceId };
  const dedupeKey = `focus_check:${checkId}`;
  const channels = userSettings.notifications.focus_check;
  if (channels.in_app) {
    await writeNotification(deps, { userId, kind: "focus_check", spaceId, data, dedupeKey });
    return;
  }
  if (!channels.push || !userSettings.focus.checkViaPush) return;
  await deps.eventBus.publish({
    busEventId: deps.ids.uuid(),
    type: "notification.push_requested",
    v: BUS_EVENT_VERSION,
    t: deps.clock.now().getTime(),
    spaceId,
    data: { pushDeliveryId: dedupeKey, userId, kind: "focus_check", data },
  });
}
