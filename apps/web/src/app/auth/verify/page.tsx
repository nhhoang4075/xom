"use client";

import { Button, Logo } from "@xom/ui";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CenteredCard } from "#src/components/centered-card.tsx";
import { FormError } from "#src/components/form-message.tsx";
import page from "#src/components/page.module.css";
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
        message: out.user.email ? `Đã đăng nhập: ${out.user.email}` : "Đã đăng nhập",
        timeout: 0,
        action: {
          label: "Đăng xuất",
          onClick: () => void logout(),
        },
      });
      router.replace(safeNext(out.redirectPath));
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 410 ? "Link đăng nhập đã hết hạn" : "Đăng nhập thất bại",
      );
      setBusy(false);
    }
  }

  return (
    <CenteredCard>
      <div className={page.stack}>
        <Logo />
        <h1 className={page.title2xl}>Xác nhận đăng nhập</h1>
        <p className={`${page.small} ${page.muted}`}>
          Bấm nút bên dưới để vào Xóm. Link chỉ dùng được một lần.
        </p>
      </div>
      {token === null ? (
        <>
          <FormError>Link không hợp lệ</FormError>
          <Button onClick={() => router.push("/login")}>Xin link mới</Button>
        </>
      ) : (
        <>
          <Button variant="primary" disabled={!token} loading={busy} onClick={() => void confirm()}>
            Đăng nhập vào Xóm
          </Button>
          {error ? (
            <>
              <FormError>{error}</FormError>
              <Button onClick={() => router.push("/login")}>Xin link mới</Button>
            </>
          ) : null}
        </>
      )}
    </CenteredCard>
  );
}
