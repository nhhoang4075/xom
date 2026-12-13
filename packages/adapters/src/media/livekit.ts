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

const isNotFound = (error: unknown): boolean => error instanceof TwirpError && error.code === "not_found";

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
      if (!isNotFound(error)) throw error;
      if (await this.isStillInRoom(removal)) throw error;
    }
  }

  private async isStillInRoom(removal: MediaParticipantRemoval): Promise<boolean> {
    try {
      const participants = await this.rooms.listParticipants(removal.mediaRoom);
      return participants.some((participant) => participant.identity === removal.identity);
    } catch (error) {
      if (isNotFound(error)) return false;
      throw error;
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
