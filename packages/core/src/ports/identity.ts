export interface IdentityProfile {
  subject: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
  pictureUrl: string | null;
}

export interface IdentityProvider {
  authUrl(state: string): string;
  exchange(code: string): Promise<IdentityProfile>;
}
