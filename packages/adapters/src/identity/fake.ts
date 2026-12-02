import type { IdentityProfile, IdentityProvider } from "@xom/core/ports/identity";

export class FakeIdentityProvider implements IdentityProvider {
  readonly profiles = new Map<string, IdentityProfile>();
  constructor(private callbackUrl = "http://localhost/auth/google/callback") {}

  authUrl(state: string): string {
    return `${this.callbackUrl}?code=${encodeURIComponent("dev@xom.local")}&state=${encodeURIComponent(state)}`;
  }

  async exchange(code: string): Promise<IdentityProfile> {
    const known = this.profiles.get(code);
    if (known) return known;
    if (!code.includes("@")) throw new Error("invalid code");
    return {
      subject: `fake-${code}`,
      email: code,
      emailVerified: true,
      name: code.split("@")[0] ?? null,
      pictureUrl: null,
    };
  }
}
