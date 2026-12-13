export type WebPushSupport = "available" | "unsupported" | "missing-key";

export type WebPushStatus =
  | "unsupported"
  | "missing-key"
  | "permission-denied"
  | "not-subscribed"
  | "subscribed";

export function webPushSupport(input: {
  serviceWorker: boolean;
  pushManager: boolean;
  notification: boolean;
  publicKey: string;
}): WebPushSupport {
  if (!input.serviceWorker || !input.pushManager || !input.notification) return "unsupported";
  if (!input.publicKey.trim()) return "missing-key";
  return "available";
}

export function webPushStatus(input: {
  support: WebPushSupport;
  permission: NotificationPermission;
  hasSubscription: boolean;
}): WebPushStatus {
  if (input.support !== "available") return input.support;
  if (input.permission === "denied") return "permission-denied";
  if (input.permission === "granted" && input.hasSubscription) return "subscribed";
  return "not-subscribed";
}

export function webPushStatusMessage(status: WebPushStatus): string | null {
  switch (status) {
    case "unsupported":
      return "Trình duyệt này không hỗ trợ thông báo.";
    case "missing-key":
      return "Thông báo trên trình duyệt chưa được cấu hình.";
    case "permission-denied":
      return "Hãy cho phép thông báo trong cài đặt của trình duyệt.";
    case "not-subscribed":
      return "Bật một mục để cho phép Xóm gửi thông báo qua trình duyệt.";
    case "subscribed":
      return null;
  }
}

export function pushNeedsSubscription(input: {
  status: WebPushStatus | "checking";
  anyPushKindOn: boolean;
}): boolean {
  return input.status === "not-subscribed" && input.anyPushKindOn;
}

export function vapidPublicKeyBytes(publicKey: string): Uint8Array<ArrayBuffer> {
  const base64 = publicKey.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}
