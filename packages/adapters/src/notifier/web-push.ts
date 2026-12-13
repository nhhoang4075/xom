import type {
  Notifier,
  NotifierPayload,
  NotifierResponse,
  NotifierSubscription,
} from "@xom/core/ports/notifier";

type WebPushClient = {
  setVapidDetails(subject: string, publicKey: string, privateKey: string): void;
  sendNotification(subscription: NotifierSubscription, payload: string): Promise<NotifierResponse>;
};

const webPushPackageName: string = "web-push";

export class WebPushNotifier implements Notifier {
  private clientPromise: Promise<WebPushClient> | undefined;

  constructor(
    private readonly options: {
      publicKey: string;
      privateKey: string;
      subject: string;
    },
  ) {}

  async send(subscription: NotifierSubscription, payload: NotifierPayload): Promise<NotifierResponse> {
    const client = await this.client();
    try {
      return await client.sendNotification(subscription, JSON.stringify(payload));
    } catch (error) {
      const statusCode = statusCodeOf(error);
      if (statusCode !== null) return { statusCode };
      throw error;
    }
  }

  private client(): Promise<WebPushClient> {
    this.clientPromise ??= import(webPushPackageName).then((module) => {
      const webPush = (module as { default: WebPushClient }).default;
      webPush.setVapidDetails(this.options.subject, this.options.publicKey, this.options.privateKey);
      return webPush;
    });
    return this.clientPromise;
  }
}

function statusCodeOf(error: unknown): number | null {
  if (typeof error !== "object" || error === null || !("statusCode" in error)) return null;
  const statusCode = error.statusCode;
  return typeof statusCode === "number" ? statusCode : null;
}
