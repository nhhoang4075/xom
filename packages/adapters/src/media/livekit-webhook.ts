import { WebhookReceiver } from "livekit-server-sdk";
import { egressReport } from "#src/recorder/egress-report.ts";

export function liveKitWebhook(apiKey: string, apiSecret: string) {
  const receiver = new WebhookReceiver(apiKey, apiSecret);
  return async (body: string, authorization: string) => {
    const event = await receiver.receive(body, authorization);
    if (event.event !== "egress_ended") return null;
    const info = event.egressInfo;
    if (!info?.egressId) throw new Error("Missing egress ID.");
    const report = egressReport(info);
    if (report.kind !== "active") return report;
    return { egressId: report.egressId, roomName: report.roomName, kind: "unsupported" as const };
  };
}

export type LiveKitWebhook = ReturnType<typeof liveKitWebhook>;
