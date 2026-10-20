"use client";

import { useRouter } from "next/navigation";
import { type SubmitEvent, useEffect, useState } from "react";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { safeNext } from "#src/lib/paths.ts";
import { useAuth } from "#src/providers/auth.tsx";

/** Hằng số: số giây chờ trước khi cho gửi lại magic link. */
const RESEND_SECONDS = 60;

/** Trang `/login` (S2, spec/11): đăng nhập bằng Google (chuyển hướng sang `/auth/google/start`) hoặc nhập email để nhận magic link (`POST /auth/email/start`), có đếm ngược gửi lại. Đã đăng nhập thì chuyển tới `?next=` (đã qua `safeNext`). `?error=` do callback Google đặt khi thất bại. */
export default function LoginPage() {
  const { me } = useAuth();
  const router = useRouter();
  const [next, setNext] = useState("/");
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setNext(safeNext(q.get("next")));
    if (q.get("error")) setError("Đăng nhập bằng Google không thành công. Hãy thử lại.");
  }, []);

  useEffect(() => {
    if (me) router.replace(next);
  }, [me, next, router]);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    void sendLink();
  }

  async function sendLink() {
    setBusy(true);
    setError(null);
    try {
      await api.startEmail(email.trim(), next);
      setSent(true);
      setWait(RESEND_SECONDS);
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 400
          ? "Email không hợp lệ."
          : "Không gửi được link. Hãy thử lại.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="center">
      <div className="card narrow stack">
        <h1>Đăng nhập vào Xóm</h1>
        <a className="btn" href={api.googleStartUrl(next)}>
          Tiếp tục với Google
        </a>
        <div className="divider">hoặc</div>
        {sent ? (
          <div className="stack">
            <p>
              Mở email để đăng nhập. Chúng tôi đã gửi link tới <strong>{email}</strong>.
            </p>
            <button type="button" className="btn" disabled={wait > 0 || busy} onClick={sendLink}>
              {wait > 0 ? `Gửi lại sau ${wait} giây` : "Gửi lại link"}
            </button>
          </div>
        ) : (
          <form className="stack" onSubmit={submit}>
            <label className="stack">
              <span>Email</span>
              <input
                type="email"
                required
                autoComplete="email"
                placeholder="lan@ex.vn"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <button type="submit" className="btn primary" disabled={busy || !email}>
              Gửi link đăng nhập
            </button>
          </form>
        )}
        {error ? <p className="error">{error}</p> : null}
      </div>
    </main>
  );
}
