"use client";

import type { InvitePreview } from "@xom/protocol";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { useRequireMe } from "#src/providers/auth.tsx";

/** Tên tiếng Việt của vai trò trong lời mời. */
const ROLE_LABEL: Record<string, string> = {
  admin: "quản trị viên",
  member: "thành viên",
  guest: "khách",
};

/** Trang `/invite/<mã>` (S8, spec/11): xem trước lời mời (`GET /invites/:code`: tên xóm, số thành viên, vai trò, còn hiệu lực không) và nút "Vào xóm" (`POST /invites/:code/accept`) rồi chuyển vào `/s/<spaceId>`. Cần đăng nhập. */
export default function InvitePage() {
  const { code } = useParams<{ code: string }>();
  const me = useRequireMe();
  const router = useRouter();
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!me) return;
    api
      .invitePreview(code)
      .then(setPreview)
      .catch((e) =>
        setError(
          e instanceof ApiError && e.status === 404
            ? "Không tìm thấy lời mời này."
            : "Không tải được lời mời.",
        ),
      );
  }, [me, code]);

  async function accept() {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      await api.acceptInvite(code);
      router.replace(`/s/${preview.spaceId}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Không vào được xóm.");
      setBusy(false);
    }
  }

  if (!me) return <main className="center">Đang tải…</main>;

  return (
    <main className="center">
      <div className="card narrow stack">
        <h1>Lời mời vào xóm</h1>
        {preview ? (
          <>
            <p>
              Bạn được mời vào xóm <strong>{preview.spaceName}</strong>
              <span className="muted">
                {" "}
                · {preview.memberCount} thành viên · vai trò {ROLE_LABEL[preview.role] ?? preview.role}
              </span>
            </p>
            {preview.valid ? (
              <button type="button" className="btn primary" disabled={busy} onClick={accept}>
                Vào xóm
              </button>
            ) : (
              <p className="error">Lời mời này đã hết hạn hoặc hết lượt dùng.</p>
            )}
          </>
        ) : error ? null : (
          <p className="muted">Đang tải…</p>
        )}
        {error ? <p className="error">{error}</p> : null}
        <Link href="/">Về trang chính</Link>
      </div>
    </main>
  );
}
