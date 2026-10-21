"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { safeNext } from "#src/lib/paths.ts";
import { useAuth } from "#src/providers/auth.tsx";
import { useToast } from "#src/providers/toast.tsx";

/**
 * Trang đích của magic link `/auth/verify?token=…` (S2, spec/11).
 * TUYỆT ĐỐI không tự gửi token: bộ quét thư của công ty mở link trước người dùng và sẽ làm cháy token dùng một lần. Chỉ gửi (`POST /auth/email/verify`) khi người dùng bấm nút; thành công thì hiện toast "Đã đăng nhập: email · Không phải bạn?" kèm nút đăng xuất (chống login CSRF).
 */
export default function VerifyPage() {
  const router = useRouter();
  const { setMe, logout } = useAuth();
  const { toast } = useToast();
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setToken(new URLSearchParams(window.location.search).get("token"));
  }, []);

  async function confirm() {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const out = await api.verifyEmail(token);
      setMe(out.user);
      // Defence against login CSRF: show whose account we just entered, with a way out.
      toast({
        kind: "info",
        message: `Đã đăng nhập: ${out.user.email} · Không phải bạn?`,
        action: {
          label: "Đăng xuất",
          onClick: () => void logout(),
        },
      });
      // api đã lọc redirectPath; lọc lại ở đây cho chắc vì đây là chỗ thực sự chuyển trang
      router.replace(safeNext(out.redirectPath));
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 410
          ? "Link đăng nhập đã hết hạn hoặc đã được dùng. Hãy xin link mới."
          : "Không đăng nhập được. Hãy thử lại.",
      );
      setBusy(false);
    }
  }

  return (
    <main className="center">
      <div className="card narrow stack">
        <h1>Đăng nhập vào Xóm</h1>
        {token === null ? (
          <>
            <p className="error">Link không hợp lệ.</p>
            <a className="btn" href="/login">
              Xin link mới
            </a>
          </>
        ) : (
          <>
            <p className="muted">Bấm nút bên dưới để hoàn tất đăng nhập.</p>
            <button type="button" className="btn primary" disabled={!token || busy} onClick={confirm}>
              Đăng nhập vào Xóm
            </button>
            {error ? (
              <>
                <p className="error">{error}</p>
                <a href="/login">Xin link mới</a>
              </>
            ) : null}
          </>
        )}
      </div>
    </main>
  );
}
