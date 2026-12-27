import { describe, expect, test } from "bun:test";
import { LiveKitMediaProvider } from "#src/media/livekit.ts";

const options = {
  url: "wss://xom.livekit.test",
  apiKey: "test-key",
  apiSecret: "test-secret-0123456789abcdef0123456789",
};
const zone = "zone-0192f5c4-7b1a-7c3e-9d2f-1a2b3c4d5e70";

describe("LiveKit microphone mute", () => {
  test("mutes only the target microphone publication", async () => {
    const calls: { url: string; body: unknown }[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (input: URL, init: { body: string }) => {
      const url = String(input);
      calls.push({ url, body: JSON.parse(init.body) });
      if (url.endsWith("/ListParticipants")) {
        return Response.json({
          participants: [
            {
              identity: "user-1",
              tracks: [
                { sid: "TR_camera", source: "CAMERA" },
                { sid: "TR_microphone", source: "MICROPHONE" },
              ],
            },
          ],
        });
      }
      return Response.json({});
    }) as unknown as typeof fetch;
    try {
      await new LiveKitMediaProvider(options).muteMicrophone({ mediaRoom: zone, identity: "user-1" });
    } finally {
      globalThis.fetch = realFetch;
    }

    expect(calls).toEqual([
      {
        url: `${options.url.replace(/^ws/, "http")}/twirp/livekit.RoomService/ListParticipants`,
        body: { room: zone },
      },
      {
        url: `${options.url.replace(/^ws/, "http")}/twirp/livekit.RoomService/MutePublishedTrack`,
        body: { room: zone, identity: "user-1", trackSid: "TR_microphone", muted: true },
      },
    ]);
  });

  test("leaves camera and absent microphone tracks unchanged", async () => {
    const calls: string[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (input: URL) => {
      const url = String(input);
      calls.push(url);
      return url.endsWith("/ListParticipants")
        ? Response.json({
            participants: [{ identity: "user-1", tracks: [{ sid: "TR_camera", source: "CAMERA" }] }],
          })
        : Response.json({});
    }) as unknown as typeof fetch;
    try {
      await new LiveKitMediaProvider(options).muteMicrophone({ mediaRoom: zone, identity: "user-1" });
    } finally {
      globalThis.fetch = realFetch;
    }

    expect(calls).toEqual([
      `${options.url.replace(/^ws/, "http")}/twirp/livekit.RoomService/ListParticipants`,
    ]);
  });
});
