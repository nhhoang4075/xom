export interface PublicJwk {
  kty: "OKP";
  crv: "Ed25519";
  x: string;
  kid: string;
  alg: "EdDSA";
  use: "sig";
}

export type TokenCheck =
  | { ok: true; claims: Record<string, unknown> }
  | { ok: false; reason: "expired" | "invalid" };

export interface TokenSigner {
  sign(claims: Record<string, unknown>, opts: { audience: string; ttlSeconds: number }): Promise<string>;
  verify(token: string, audience: string): Promise<TokenCheck>;
  publicKeys(): Promise<PublicJwk[]>;
}
