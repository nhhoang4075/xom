"use client";

import { Button } from "@xom/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CenteredCard } from "#src/components/centered-card.tsx";
import { FormError, Hint } from "#src/components/form-message.tsx";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { safeNext } from "#src/lib/paths.ts";
import { useAuth } from "#src/providers/auth.tsx";
import { useToast } from "#src/providers/toast.tsx";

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
      toast({
        kind: "info",
        message: `Đã đăng nhập: ${out.user.email} · Không phải bạn?`,
        action: {
          label: "Đăng xuất",
          onClick: () => void logout(),
        },
      });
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
    <CenteredCard title="Đăng nhập vào Xóm">
      {token === null ? (
        <>
          <FormError>Link không hợp lệ.</FormError>
          <Link href="/login">Xin link mới</Link>
        </>
      ) : (
        <>
          <Hint>Bấm nút bên dưới để hoàn tất đăng nhập.</Hint>
          <Button variant="primary" disabled={!token} loading={busy} onClick={() => void confirm()}>
            Đăng nhập vào Xóm
          </Button>
          {error ? (
            <>
              <FormError>{error}</FormError>
              <Link href="/login">Xin link mới</Link>
            </>
          ) : null}
        </>
      )}
    </CenteredCard>
  );
}
