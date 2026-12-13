export interface MediaTokenOptions {
  mediaRoom: string;
  identity: string;
  name: string;
  canPublish: boolean;
  canPublishScreenShare: boolean;
  ttlSeconds: number;
}

export interface SignedMediaToken {
  url: string;
  token: string;
}

export interface MediaParticipantRemoval {
  mediaRoom: string;
  identity: string;
  revokeBeforeMs: number;
}

export interface MediaProvider {
  signToken(options: MediaTokenOptions): Promise<SignedMediaToken>;
  removeParticipant(removal: MediaParticipantRemoval): Promise<void>;
}
