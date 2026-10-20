import type { IdentityProfile, IdentityProvider } from "@xom/core/ports/identity";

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
