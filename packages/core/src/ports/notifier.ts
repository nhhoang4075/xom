import type { NOTIFICATION_KINDS } from "@xom/protocol";

export type NotifierSubscription = {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
};

export type NotifierPayload = {
  title: string;
  body: string;
  url: string;
  pushDeliveryId: string;
  kind: (typeof NOTIFICATION_KINDS)[number];
  data: Record<string, unknown>;
};

export type NotifierResponse = {
  statusCode: number;
};

export interface Notifier {
  send(subscription: NotifierSubscription, payload: NotifierPayload): Promise<NotifierResponse>;
}
