import type { IdentityProfile, IdentityProvider } from "@xom/core/ports/identity";

/** Tuỳ chọn cho {@link GoogleIdentityProvider}: thông tin OAuth của ứng dụng Google. */
export interface GoogleOptions {
  clientId: string;
  clientSecret: string;
  /** URL callback đã đăng ký với Google (api, `/auth/google/callback`). */
  redirectUri: string;
  /** Hàm `fetch` thay thế (test truyền bản giả); mặc định là `fetch` toàn cục. */
  fetch?: typeof fetch;
}

/**
 * Đăng nhập Google theo luồng OAuth 2.0 authorization code, dùng `fetch` thuần.
 * `authUrl` dựng URL đồng ý của Google (scope `openid email profile`, luôn hỏi chọn tài khoản); `exchange` đổi `code` lấy token rồi gọi userinfo, ném lỗi nếu Google từ chối hoặc thiếu `sub`/`email`. `emailVerified` chỉ true khi Google báo đúng như vậy.
 */
export class GoogleIdentityProvider implements IdentityProvider {
  private fetchFn: typeof fetch;
  constructor(private opts: GoogleOptions) {
    this.fetchFn = opts.fetch ?? fetch;
  }

  /** URL chuyển người dùng sang trang đăng nhập Google; `state` là chuỗi đã ký để chống CSRF. */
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

  /** Đổi `code` từ callback lấy hồ sơ danh tính (`subject`, email, cờ đã xác minh, tên, ảnh). */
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

/**
 * Nhà cung cấp giả cho dev/test ("chọn người dùng có sẵn"): `authUrl` trỏ thẳng về callback với `code=<email>`, `exchange` đổi code đó thành hồ sơ đã xác minh.
 * Nguy hiểm: cho ai đăng nhập thành ai, nên `createIdentityProvider` chỉ cho dùng khi `APP_ENV` là dev hoặc test.
 */
export class FakeIdentityProvider implements IdentityProvider {
  /** Hồ sơ đặt sẵn theo `code`; code lạ được coi là địa chỉ email. */
  readonly profiles = new Map<string, IdentityProfile>();
  constructor(private callbackUrl = "http://localhost/auth/google/callback") {}

  /** Không đi qua Google: trả thẳng URL callback với `code` là một email giả, như thể Google đã đồng ý. */
  authUrl(state: string): string {
    return `${this.callbackUrl}?code=${encodeURIComponent("dev@xom.local")}&state=${encodeURIComponent(state)}`;
  }

  /** Đổi `code` thành hồ sơ: lấy hồ sơ đặt sẵn, nếu không có thì coi `code` là email (đã xác minh). */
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
