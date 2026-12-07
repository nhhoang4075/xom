"use client";

import { useQuery } from "@tanstack/react-query";
import { Button, Skeleton } from "@xom/ui";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { CenteredCard } from "#src/components/centered-card.tsx";
import { FormError, Hint } from "#src/components/form-message.tsx";
import { OutsideFrame } from "#src/components/outside-frame.tsx";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { useRequireMe } from "#src/providers/auth.tsx";

const ROLE_LABEL: Record<string, string> = {
  admin: "quản lý",
  member: "thành viên",
  guest: "khách",
};

export default function InvitePage() {
  const { code } = useParams<{ code: string }>();
  const me = useRequireMe();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [expired, setExpired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const preview = useQuery({
    queryKey: ["invites", code],
    queryFn: () => api.invitePreview(code),
    enabled: Boolean(me),
    staleTime: 0,
    retry: false,
  });
  const missing = preview.error instanceof ApiError && preview.error.status === 404;

  async function accept() {
    if (!preview.data) return;
    setBusy(true);
    setError(null);
    try {
      await api.acceptInvite(code);
      router.replace(`/s/${preview.data.spaceId}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 410) setExpired(true);
      else setError(e instanceof ApiError ? e.message : "Không vào được xóm.");
      setBusy(false);
    }
  }

  if (!me) return <CenteredCard title="Lời mời vào xóm">Đang tải…</CenteredCard>;

  return (
    <OutsideFrame>
      <CenteredCard title={preview.data?.spaceName ?? "Lời mời vào xóm"}>
        {preview.isPending ? <Skeleton variant="card" /> : null}
        {preview.isError ? (
          <>
            <FormError>{missing ? "Không tìm thấy lời mời này." : "Không tải được lời mời."}</FormError>
            {missing ? null : (
              <Button loading={preview.isFetching} onClick={() => void preview.refetch()}>
                Thử lại
              </Button>
            )}
          </>
        ) : null}
        {preview.data ? (
          <>
            <Hint>
              {preview.data.memberCount} thành viên · vai trò{" "}
              {ROLE_LABEL[preview.data.role] ?? preview.data.role}
            </Hint>
            {preview.data.valid && !expired ? (
              <Button variant="primary" loading={busy} onClick={() => void accept()}>
                Vào xóm
              </Button>
            ) : (
              <FormError>Lời mời đã hết hạn. Nhờ người mời gửi link mới</FormError>
            )}
          </>
        ) : null}
        {error ? <FormError>{error}</FormError> : null}
        <Link href="/">Về trang chủ</Link>
      </CenteredCard>
    </OutsideFrame>
  );
}
