import type {
  Notifier,
  NotifierPayload,
  NotifierResponse,
  NotifierSubscription,
} from "@xom/core/ports/notifier";

export type NotifierSend = {
  subscription: NotifierSubscription;
  payload: NotifierPayload;
};

export class FakeNotifier implements Notifier {
  readonly sent: NotifierSend[] = [];
  readonly responses: number[] = [];
  readonly failures: unknown[] = [];

  async send(subscription: NotifierSubscription, payload: NotifierPayload): Promise<NotifierResponse> {
    this.sent.push({
      subscription: { ...subscription, keys: { ...subscription.keys } },
      payload: { ...payload },
    });
    const failure = this.failures.shift();
    if (failure !== undefined) throw failure;
    return { statusCode: this.responses.shift() ?? 201 };
  }
}
