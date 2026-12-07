"use client";

import { useQuery } from "@tanstack/react-query";
import { templateMap } from "@xom/core/sim";
import { Button, Icon, Skeleton } from "@xom/ui";
import { Link2, UserRound, Users } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { CenteredCard } from "#src/components/centered-card.tsx";
import { FormError } from "#src/components/form-message.tsx";
import { MapPreview } from "#src/components/map-preview.tsx";
import { OutsideFrame } from "#src/components/outside-frame.tsx";
import page from "#src/components/page.module.css";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { useRequireMe } from "#src/providers/auth.tsx";
import styles from "./page.module.css";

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
      router.replace(`/s/${preview.data.spaceId}/prejoin`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 410) setExpired(true);
      else setError(e instanceof ApiError ? e.message : "Không vào được xóm");
      setBusy(false);
    }
  }

  if (!me) return <main className={page.loading}>Đang tải…</main>;

  const invite = preview.data;
  const gone = invite !== undefined && (!invite.valid || expired);

  return (
    <OutsideFrame>
      <CenteredCard width="invite">
        {preview.isPending ? <Skeleton variant="card" /> : null}
        {preview.isError ? (
          <>
            <FormError>{missing ? "Không tìm thấy lời mời" : "Không tải được lời mời"}</FormError>
            {missing ? null : (
              <Button loading={preview.isFetching} onClick={() => void preview.refetch()}>
                Thử lại
              </Button>
            )}
          </>
        ) : null}
        {gone ? (
          <div className={styles.expired}>
            <span className={styles.illustration}>
              <Icon icon={Link2} size={24} />
            </span>
            <h1 className={page.title2xl}>Lời mời đã hết hạn</h1>
            <Button onClick={() => router.push("/spaces")}>Về Khám phá</Button>
          </div>
        ) : null}
        {invite && !gone ? (
          <>
            <MapPreview map={templateMap("team_office")} height={150} />
            <div className={page.stack}>
              <p className={page.eyebrow}>Lời mời vào xóm</p>
              <h1 className={page.title3xl}>{invite.spaceName}</h1>
            </div>
            <div className={page.row}>
              <span className={styles.inviter}>
                <Icon icon={UserRound} />
              </span>
              <span className={`${page.small} ${page.muted}`}>Tên người mời sắp có</span>
            </div>
            <div className={`${page.row} ${page.small} ${page.muted}`}>
              <span className={styles.fact}>
                <Icon icon={Users} size={16} />
                {invite.memberCount} thành viên
              </span>
              <span>vai trò {ROLE_LABEL[invite.role] ?? invite.role}</span>
              <span>Số người online sắp có</span>
            </div>
            <Button variant="primary" loading={busy} onClick={() => void accept()}>
              Vào xóm
            </Button>
            {error ? <FormError>{error}</FormError> : null}
          </>
        ) : null}
      </CenteredCard>
    </OutsideFrame>
  );
}
