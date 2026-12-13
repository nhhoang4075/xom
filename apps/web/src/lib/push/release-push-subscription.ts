import { api } from "#src/lib/api/endpoints.ts";

export async function releasePushSubscription(
  removeOnServer: (endpoint: string) => Promise<unknown> = api.deletePushSubscription,
): Promise<void> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (!subscription) return;
    await removeOnServer(subscription.endpoint).catch(() => undefined);
    await subscription.unsubscribe().catch(() => false);
  } catch {}
}
