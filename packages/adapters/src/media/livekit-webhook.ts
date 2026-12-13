import { EgressStatus, WebhookReceiver } from "livekit-server-sdk";

export function liveKitWebhook(apiKey: string, apiSecret: string) {
  const receiver = new WebhookReceiver(apiKey, apiSecret);
  return async (body: string, authorization: string) => {
    const event = await receiver.receive(body, authorization);
    if (event.event !== "egress_ended") return null;
    const info = event.egressInfo;
    if (!info?.egressId) throw new Error("Missing egress ID.");
    const { egressId, roomName, status, fileResults } = info;
    const file = fileResults[0];
    const source = { egressId, roomName };
    if (status === EgressStatus.EGRESS_LIMIT_REACHED) return { ...source, kind: "limit" as const };
    if (status === EgressStatus.EGRESS_FAILED && !file && info.result.case !== "file")
      return { ...source, kind: "failed" as const };
    if (status !== EgressStatus.EGRESS_COMPLETE || !file || fileResults.length !== 1)
      return { ...source, kind: "unsupported" as const };
    return {
      ...source,
      kind: "complete" as const,
      objectKey: file.filename,
      sizeBytes: file.size,
      durationNs: file.duration,
    };
  };
}

export type LiveKitWebhook = ReturnType<typeof liveKitWebhook>;
