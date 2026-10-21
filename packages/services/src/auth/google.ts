import { finishLogin, type LoginOutcome, upsertUser } from "#src/auth/login.ts";
import { safeRedirectPath } from "#src/auth/redirect-path.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, forbidden } from "#src/shared/errors.ts";

/** `aud` của JWT `state` OAuth: khác AccessToken nên không dùng thay nhau được. */
const OAUTH_STATE_AUDIENCE = "xom:oauth-state";

/**
 * Bắt đầu đăng nhập Google: trả URL Google và `nonce`.
 * HTTP layer phải lưu nonce trong cookie ngắn hạn để buộc `state` (ký, sống 10 phút) vào đúng trình duyệt này; `state` chứa nonce và đường dẫn chuyển hướng đã qua {@link safeRedirectPath}.
 */
export async function startGoogleLogin(
  deps: Pick<Deps, "ids" | "signer" | "identity" | "config">,
  input: { redirectPath?: string | undefined },
): Promise<{ url: string; nonce: string }> {
  const nonce = deps.ids.token(16);
  const state = await deps.signer.sign(
    { n: nonce, r: safeRedirectPath(input.redirectPath, deps.config.webOrigin) },
    { audience: OAUTH_STATE_AUDIENCE, ttlSeconds: 600 },
  );
  return { url: deps.identity.authUrl(state), nonce };
}

/**
 * Hoàn tất đăng nhập Google (callback): kiểm `state` ký đúng và khớp `nonce` cookie, đổi `code` lấy hồ sơ, rồi tìm hoặc tạo user và cấp phiên.
 * Lỗi: state/nonce sai hoặc đổi code thất bại thì `bad_request`; email Google chưa xác minh thì `forbidden`.
 */
export async function finishGoogleLogin(
  deps: Pick<Deps, "db" | "clock" | "ids" | "config" | "signer" | "identity">,
  input: { code: string; state: string; nonce: string | null | undefined; userAgent?: string | null },
): Promise<LoginOutcome> {
  const checked = await deps.signer.verify(input.state, OAUTH_STATE_AUDIENCE);
  const st = checked.ok ? checked.claims : null;
  if (!st || !input.nonce || st.n !== input.nonce)
    throw new AppError("bad_request", "Phiên đăng nhập Google không hợp lệ, hãy thử lại.");
  let profile: Awaited<ReturnType<typeof deps.identity.exchange>>;
  try {
    profile = await deps.identity.exchange(input.code);
  } catch {
    throw new AppError("bad_request", "Không đăng nhập được bằng Google, hãy thử lại.");
  }
  if (!profile.emailVerified) throw forbidden("Email Google này chưa được xác minh.");
  const user = await upsertUser(deps, {
    provider: "google",
    subject: profile.subject,
    email: profile.email,
    name: profile.name,
  });
  return finishLogin(
    deps,
    user,
    input.userAgent,
    typeof st.r === "string" ? safeRedirectPath(st.r, deps.config.webOrigin) : null,
  );
}
