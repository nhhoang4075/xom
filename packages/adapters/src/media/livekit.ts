import type {
  MediaParticipantRemoval,
  MediaProvider,
  MediaTokenOptions,
  SignedMediaToken,
} from "@xom/core/ports/media";
import { AccessToken, RoomServiceClient, TwirpError } from "livekit-server-sdk";

export interface LiveKitOptions {
  url: string;
  apiKey: string;
  apiSecret: string;
}

const isParticipantMissing = (error: unknown): boolean =>
  error instanceof TwirpError &&
  error.code === "not_found" &&
  /participant does not exist/i.test(error.message);

export class LiveKitMediaProvider implements MediaProvider {
  private readonly rooms: RoomServiceClient;

  constructor(private options: LiveKitOptions) {
    this.rooms = new RoomServiceClient(options.url, options.apiKey, options.apiSecret);
  }

  async removeParticipant(removal: MediaParticipantRemoval): Promise<void> {
    try {
      await this.rooms.removeParticipant(removal.mediaRoom, removal.identity, {
        revokeTokenTs: BigInt(Math.floor(removal.revokeBeforeMs / 1000)),
      });
    } catch (error) {
      if (!isParticipantMissing(error)) throw error;
    }
  }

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
