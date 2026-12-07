import type {
  MediaParticipantRemoval,
  MediaProvider,
  MediaTokenOptions,
  SignedMediaToken,
} from "@xom/core/ports/media";

export const FAKE_MEDIA_URL = "wss://media.fake.test";

export class FakeMediaProvider implements MediaProvider {
  readonly signed: MediaTokenOptions[] = [];
  readonly removed: MediaParticipantRemoval[] = [];

  async removeParticipant(removal: MediaParticipantRemoval): Promise<void> {
    this.removed.push(removal);
  }

  async signToken(options: MediaTokenOptions): Promise<SignedMediaToken> {
    this.signed.push(options);
    const { mediaRoom, identity, canPublish, ttlSeconds } = options;
    return {
      url: FAKE_MEDIA_URL,
      token: `fake-media-token.${mediaRoom}.${identity}.${canPublish ? "pub" : "sub"}.${ttlSeconds}`,
    };
  }
}
