import type {
  MediaMicrophoneMute,
  MediaParticipantRemoval,
  MediaProvider,
  MediaTokenOptions,
  SignedMediaToken,
} from "@xom/core/ports/media";
import { AccessToken, RoomServiceClient, TrackSource, TwirpError } from "livekit-server-sdk";

export interface LiveKitOptions {
  url: string;
  apiKey: string;
  apiSecret: string;
}

function publishSources(screenShare: boolean): TrackSource[] {
  const sources = [TrackSource.CAMERA, TrackSource.MICROPHONE];
  return screenShare ? [...sources, TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO] : sources;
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

  async muteMicrophone(mute: MediaMicrophoneMute): Promise<void> {
    const participants = await this.rooms.listParticipants(mute.mediaRoom);
    const participant = participants.find((item) => item.identity === mute.identity);
    const microphone = participant?.tracks.find((track) => track.source === TrackSource.MICROPHONE);
    if (microphone) {
      await this.rooms.mutePublishedTrack(mute.mediaRoom, mute.identity, microphone.sid, true);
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
      ...(o.canPublish ? { canPublishSources: publishSources(o.canPublishScreenShare) } : {}),
    });
    return { url: this.options.url, token: await at.toJwt() };
  }
}
