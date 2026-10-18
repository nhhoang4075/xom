/** Stateless signed tokens (HMAC). Used for access tokens and OAuth `state`; not for single-use secrets. */
export interface TokenSigner {
  /** Sign `payload` (JSON object) so it expires `ttlSeconds` after the signer's clock `now`. */
  sign(payload: Record<string, unknown>, ttlSeconds: number): Promise<string>;
  /** Returns the payload, or null when the signature is wrong, the token is malformed or expired. */
  verify(token: string): Promise<Record<string, unknown> | null>;
}
