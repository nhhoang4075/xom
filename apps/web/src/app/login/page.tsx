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
import { getTurnstileSiteKey, resolveHumanCheckToken } from "#src/lib/turnstile.ts";
import { useAuth } from "#src/providers/auth.tsx";
import { GoogleButton } from "./_components/google-button.tsx";
import { TurnstileWidget } from "./_components/turnstile-widget.tsx";
import styles from "./page.module.css";

const RESEND_SECONDS = 60;
const TURNSTILE_SITE_KEY = getTurnstileSiteKey(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);

export default function LoginPage() {
  const { me } = useAuth();
  const router = useRouter();
  const [next, setNext] = useState("/");
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  const [humanCheckToken, setHumanCheckToken] = useState<string | null>(null);
  const [turnstileResetVersion, setTurnstileResetVersion] = useState(0);
  const [turnstileRetryVersion, setTurnstileRetryVersion] = useState(0);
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
    const resolvedToken = resolveHumanCheckToken(TURNSTILE_SITE_KEY, humanCheckToken);
    if (!email.trim() || !resolvedToken || busy || (sent && wait > 0)) return;

    setBusy(true);
    setError(null);
    if (TURNSTILE_SITE_KEY) setHumanCheckToken(null);
    try {
      await api.startEmail(email.trim(), resolvedToken, next);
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
      if (TURNSTILE_SITE_KEY) setTurnstileResetVersion((version) => version + 1);
    }
  }

  return (
    <CenteredCard>
      <div className={page.stack}>
        <Logo />
        <h1 className={page.title2xl}>Đăng nhập hoặc đăng ký</h1>
      </div>
      <GoogleButton
        disabled={!isGoogleLoginEnabled(process.env.NEXT_PUBLIC_GOOGLE_LOGIN)}
        onClick={() => window.location.assign(api.googleStartUrl(next))}
      />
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
        {TURNSTILE_SITE_KEY ? (
          <TurnstileWidget
            key={turnstileRetryVersion}
            siteKey={TURNSTILE_SITE_KEY}
            resetVersion={turnstileResetVersion}
            onTokenChange={setHumanCheckToken}
            onRetry={() => setTurnstileRetryVersion((version) => version + 1)}
          />
        ) : null}
        <Button
          type="submit"
          variant="primary"
          loading={busy}
          disabled={
            !email.trim() ||
            !resolveHumanCheckToken(TURNSTILE_SITE_KEY, humanCheckToken) ||
            (sent && wait > 0)
          }
        >
          {sent && wait > 0 ? `Gửi lại sau ${wait} giây` : "Gửi link đăng nhập"}
        </Button>
      </form>
    </CenteredCard>
  );
}
