"use client";

import { Button, Field, Icon, Logo } from "@xom/ui";
import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { type SubmitEvent, useEffect, useState } from "react";
import { CenteredCard } from "#src/components/centered-card.tsx";
import { FormError } from "#src/components/form-message.tsx";
import page from "#src/components/page.module.css";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { isGoogleLoginEnabled } from "#src/lib/google-login.ts";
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
  const [error, setError] = useState<{ email: boolean; message: string } | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setNext(safeNext(q.get("next")));
    if (q.get("error")) setError({ email: false, message: "Đăng nhập Google thất bại" });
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
          ? { email: true, message: "Email không hợp lệ" }
          : { email: false, message: "Không gửi được link" },
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <CenteredCard>
      <div className={page.stack}>
        <Logo />
        <h1 className={page.title2xl}>Đăng nhập hoặc đăng ký</h1>
      </div>
      <Button
        disabled={!isGoogleLoginEnabled(process.env.NEXT_PUBLIC_GOOGLE_LOGIN)}
        onClick={() => window.location.assign(api.googleStartUrl(next))}
      >
        <Logo wordmark={false} className={styles.mark} />
        Tiếp tục với Google
      </Button>
      <div className={styles.divider}>hoặc</div>
      <form className={styles.form} onSubmit={submit}>
        <Field
          label="Email"
          type="email"
          required
          autoComplete="email"
          placeholder="ten@email.com"
          value={email}
          error={error?.email ? error.message : undefined}
          onChange={(e) => {
            setEmail(e.target.value);
            setSent(false);
          }}
        />
        {sent ? (
          <p className={styles.sent} role="status">
            <Icon icon={Check} size={16} />
            Mở email để đăng nhập
          </p>
        ) : null}
        {error && !error.email ? <FormError>{error.message}</FormError> : null}
        <Button type="submit" variant="primary" loading={busy} disabled={!email || (sent && wait > 0)}>
          {sent && wait > 0 ? `Gửi lại sau ${wait} giây` : "Gửi link đăng nhập"}
        </Button>
      </form>
    </CenteredCard>
  );
}
