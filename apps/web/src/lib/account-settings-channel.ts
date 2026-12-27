export const ACCOUNT_SETTINGS_CHANNEL = "xom:account-settings";

let channel: BroadcastChannel | undefined;

function openChannel(): BroadcastChannel | undefined {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return undefined;
  channel ??= new BroadcastChannel(ACCOUNT_SETTINGS_CHANNEL);
  return channel;
}

export function announceSettingsSaved(): void {
  openChannel()?.postMessage("saved");
}

export function onSettingsSavedElsewhere(listener: () => void): () => void {
  const open = openChannel();
  open?.addEventListener("message", listener);
  return () => open?.removeEventListener("message", listener);
}
