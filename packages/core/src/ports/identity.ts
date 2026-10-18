export interface IdentityProfile {
  /** Stable subject at the provider (Google `sub`). */
  subject: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
  pictureUrl: string | null;
}

/** External identity provider (Google OAuth 2.0 authorization-code flow). */
export interface IdentityProvider {
  /** URL to send the browser to. `state` is opaque and echoed back to the callback. */
  authUrl(state: string): string;
  /** Exchange the callback `code` for the user's profile. Throws on a bad code. */
  exchange(code: string): Promise<IdentityProfile>;
}
