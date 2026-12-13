import { schema } from "@xom/db";
import type { PushSubscriptionRequest } from "@xom/protocol";
import { and, eq } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";
import { AppError } from "#src/shared/errors.ts";

const { pushSubscriptions } = schema;

const PUSH_SERVICE_HOSTS = [
  "fcm.googleapis.com",
  "push.services.mozilla.com",
  "push.apple.com",
  "notify.windows.com",
];

export function isSafePushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  return PUSH_SERVICE_HOSTS.some((service) => host === service || host.endsWith(`.${service}`));
}

export async function registerPushSubscription(
  deps: Pick<Deps, "db">,
  userId: string,
  request: PushSubscriptionRequest,
): Promise<void> {
  if (!isSafePushEndpoint(request.endpoint)) {
    throw new AppError("validation_failed", "Địa chỉ nhận thông báo đẩy không hợp lệ.");
  }
  await deps.db
    .insert(pushSubscriptions)
    .values({
      userId,
      endpoint: request.endpoint,
      p256dh: request.keys.p256dh,
      auth: request.keys.auth,
    })
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: {
        userId,
        p256dh: request.keys.p256dh,
        auth: request.keys.auth,
      },
    });
}

export async function deletePushSubscription(
  deps: Pick<Deps, "db">,
  userId: string,
  endpoint: string,
): Promise<void> {
  await deps.db
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, endpoint)));
}

export async function listPushSubscriptions(deps: Pick<Deps, "db">, userId: string) {
  return deps.db
    .select({
      id: pushSubscriptions.id,
      endpoint: pushSubscriptions.endpoint,
      p256dh: pushSubscriptions.p256dh,
      auth: pushSubscriptions.auth,
    })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId));
}

export async function deleteExpiredPushSubscription(
  deps: Pick<Deps, "db">,
  subscriptionId: string,
): Promise<void> {
  await deps.db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, subscriptionId));
}
