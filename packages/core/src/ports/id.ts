/** Source of identifiers and unguessable secrets. */
export interface IdGenerator {
  /** New UUIDv7 string. */
  uuid(): string;
  /** `bytes` random bytes encoded as base64url (no padding). Used for session, magic link and connection tokens. */
  token(bytes?: number): string;
}
