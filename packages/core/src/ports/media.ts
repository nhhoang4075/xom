export interface MediaTokenOptions {
  mediaRoom: string;
  identity: string;
  name: string;
  canPublish: boolean;
  ttlSeconds: number;
}

export interface SignedMediaToken {
  url: string;
  token: string;
}

export interface MediaProvider {
  signToken(options: MediaTokenOptions): Promise<SignedMediaToken>;
}
