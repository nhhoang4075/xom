import { expect, test } from "bun:test";
import { createHash, createHmac } from "node:crypto";
import { liveKitWebhook } from "#src/media/livekit-webhook.ts";

const apiKey = "livekit-test-key";
const apiSecret = "livekit-test-secret-12345678901234567890";

function signWebhook(body: string) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const payload = encode({
    iss: apiKey,
    exp: Math.floor(Date.now() / 1000) + 60,
    sha256: createHash("sha256").update(body).digest("base64"),
  });
  const token = `${encode({ alg: "HS256", typ: "JWT" })}.${payload}`;
  return `${token}.${createHmac("sha256", apiSecret).update(token).digest("base64url")}`;
}

function egressEnded(fileResults: unknown[], status = "EGRESS_LIMIT_REACHED") {
  return JSON.stringify({
    event: "egress_ended",
    egressInfo: {
      egressId: "EG_limit",
      roomName: "zone-0192f5c4-7b1a-7c3e-9d2f-1a2b3c4d5e6f",
      status,
      fileResults,
    },
  });
}

test("maps a provider limit with one playable file to limit_reached", async () => {
  const body = egressEnded([
    {
      filename:
        "spaces/0192f5c4-7b1a-7c3e-9d2f-1a2b3c4d5e6f/recordings/0192f5c4-7b1a-7c3e-9d2f-1a2b3c4d5e70.mp4",
      size: "1",
      duration: "7200000000000",
    },
  ]);
  const report = await liveKitWebhook(apiKey, apiSecret)(body, signWebhook(body));

  expect(report).toEqual({
    egressId: "EG_limit",
    roomName: "zone-0192f5c4-7b1a-7c3e-9d2f-1a2b3c4d5e6f",
    kind: "limit_reached",
    objectKey:
      "spaces/0192f5c4-7b1a-7c3e-9d2f-1a2b3c4d5e6f/recordings/0192f5c4-7b1a-7c3e-9d2f-1a2b3c4d5e70.mp4",
    sizeBytes: 1n,
    durationNs: 7200000000000n,
  });
});

test("maps a provider limit without a playable file to failed", async () => {
  const webhook = liveKitWebhook(apiKey, apiSecret);
  const bodies = [
    egressEnded([]),
    egressEnded([
      {
        filename:
          "spaces/0192f5c4-7b1a-7c3e-9d2f-1a2b3c4d5e6f/recordings/0192f5c4-7b1a-7c3e-9d2f-1a2b3c4d5e70.mp4",
        size: "1",
        duration: "0",
      },
    ]),
  ];
  const reports = await Promise.all(bodies.map((body) => webhook(body, signWebhook(body))));

  expect(reports.map((report) => report?.kind)).toEqual(["failed", "failed"]);
});

test("treats an egress that is still running as unsupported", async () => {
  const body = egressEnded([], "EGRESS_ACTIVE");
  const report = await liveKitWebhook(apiKey, apiSecret)(body, signWebhook(body));

  expect(report).toEqual({
    egressId: "EG_limit",
    roomName: "zone-0192f5c4-7b1a-7c3e-9d2f-1a2b3c4d5e6f",
    kind: "unsupported",
  });
});
