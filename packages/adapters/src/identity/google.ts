import type { IdentityProfile, IdentityProvider } from "@xom/core/ports/identity";

export interface GoogleOptions {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  fetch?: typeof fetch;
}

export class GoogleIdentityProvider implements IdentityProvider {
  private fetchFn: typeof fetch;
  constructor(private opts: GoogleOptions) {
    this.fetchFn = opts.fetch ?? fetch;
  }

  authUrl(state: string): string {
    const q = new URLSearchParams({
      client_id: this.opts.clientId,
      redirect_uri: this.opts.redirectUri,
      response_type: "code",
      scope: "openid email profile",
      state,
      prompt: "select_account",
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
  }

  async exchange(code: string): Promise<IdentityProfile> {
    const tokenRes = await this.fetchFn("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: this.opts.clientId,
        client_secret: this.opts.clientSecret,
        redirect_uri: this.opts.redirectUri,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenRes.ok) throw new Error(`Google token exchange failed: ${tokenRes.status}`);
    const { access_token } = (await tokenRes.json()) as { access_token?: string };
    if (!access_token) throw new Error("Google token response has no access_token");

    const infoRes = await this.fetchFn("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${access_token}` },
    });
    if (!infoRes.ok) throw new Error(`Google userinfo failed: ${infoRes.status}`);
    const info = (await infoRes.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };
    if (!info.sub || !info.email) throw new Error("Google profile is missing sub or email");
    return {
      subject: info.sub,
      email: info.email,
      emailVerified: info.email_verified === true,
      name: info.name ?? null,
      pictureUrl: info.picture ?? null,
    };
  }
}
