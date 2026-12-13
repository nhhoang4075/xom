import { describe, expect, test } from "bun:test";
import type { MediaProvider } from "@xom/core/ports/media";

const ROOM = "zone-0192f5c4-7b1a-7c3e-9d2f-1a2b3c4d5e6f";

export function testMediaContract(name: string, makeMedia: () => MediaProvider) {
  describe(`MediaProvider contract: ${name}`, () => {
    test("returns a url and a non-empty token for one user in one room", async () => {
      const media = makeMedia();
      const out = await media.signToken({
        mediaRoom: ROOM,
        identity: "user-1",
        name: "Thanh",
        canPublish: true,
        canPublishScreenShare: true,
        ttlSeconds: 600,
      });
      expect(new URL(out.url).protocol).toMatch(/^wss?:$/);
      expect(out.token.length).toBeGreaterThan(0);
    });

    test("different rooms or users give different tokens", async () => {
      const media = makeMedia();
      const base = { name: "Thanh", canPublish: true, canPublishScreenShare: false, ttlSeconds: 600 };
      const a = await media.signToken({ ...base, mediaRoom: ROOM, identity: "user-1" });
      const b = await media.signToken({ ...base, mediaRoom: ROOM, identity: "user-2" });
      const c = await media.signToken({
        ...base,
        mediaRoom: "space-0192f5c4-7b1a-7c3e-9d2f-1a2b3c4d5e6f",
        identity: "user-1",
      });
      expect(new Set([a.token, b.token, c.token]).size).toBe(3);
    });
  });
}
