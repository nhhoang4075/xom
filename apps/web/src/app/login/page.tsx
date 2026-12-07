"use client";

import { Button, Field } from "@xom/ui";
import { useRouter } from "next/navigation";
import { type SubmitEvent, useEffect, useState } from "react";
import { CenteredCard } from "#src/components/centered-card.tsx";
import { FormError } from "#src/components/form-message.tsx";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { safeNext } from "#src/lib/paths.ts";
import { useAuth } from "#src/providers/auth.tsx";
import styles from "./page.module.css";

const RESEND_SECONDS = 60;

export default function LoginPage() {
  const { me } = useAuth();
  const router = useRouter();
  const [next, setNext] = useState("/");
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [googleFailed, setGoogleFailed] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setNext(safeNext(q.get("next")));
    setGoogleFailed(Boolean(q.get("error")));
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
    setGoogleFailed(false);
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
    <CenteredCard title="Đăng nhập vào Xóm">
      {googleFailed ? <FormError>Đăng nhập bằng Google không thành công. Hãy thử lại.</FormError> : null}
      <Button onClick={() => window.location.assign(api.googleStartUrl(next))}>Tiếp tục với Google</Button>
      <div className={styles.divider}>hoặc</div>
      {sent ? (
        <div className={styles.stack}>
          <p className={styles.text} role="status">
            Mở email để đăng nhập. Link đã được gửi tới <strong>{email}</strong>. Không thấy?
          </p>
          <Button disabled={wait > 0} loading={busy} onClick={() => void sendLink()}>
            {wait > 0 ? `Gửi lại sau ${wait} giây` : "Gửi lại link"}
          </Button>
          {error ? <FormError>{error}</FormError> : null}
        </div>
      ) : (
        <form className={styles.stack} onSubmit={submit}>
          <Field
            label="Email"
            type="email"
            required
            autoComplete="email"
            placeholder="lan@ex.vn"
            value={email}
            error={error ?? undefined}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Button type="submit" variant="primary" loading={busy} disabled={!email}>
            Gửi link đăng nhập
          </Button>
        </form>
      )}
    </CenteredCard>
  );
}
