import type { MediaProvider, MediaTokenOptions, SignedMediaToken } from "@xom/core/ports/media";
import { AccessToken } from "livekit-server-sdk";

export interface LiveKitOptions {
  url: string;
  apiKey: string;
  apiSecret: string;
}

export class LiveKitMediaProvider implements MediaProvider {
  constructor(private options: LiveKitOptions) {}

  async signToken(o: MediaTokenOptions): Promise<SignedMediaToken> {
    const at = new AccessToken(this.options.apiKey, this.options.apiSecret, {
      identity: o.identity,
      name: o.name,
      ttl: o.ttlSeconds,
    });
    at.addGrant({
      room: o.mediaRoom,
      roomJoin: true,
      canSubscribe: true,
      canPublish: o.canPublish,
      canPublishData: o.canPublish,
    });
    return { url: this.options.url, token: await at.toJwt() };
  }
}
