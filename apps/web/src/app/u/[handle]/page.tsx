"use client";

import type { Profile } from "@xom/protocol";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { api } from "#src/lib/api/endpoints.ts";

/** Trang hồ sơ công khai `/u/:handle` (S5). */
export default function UserProfilePage() {
  const params = useParams<{ handle: string }>();
  const handle = params?.handle;
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!handle) return;
    setLoading(true);
    setError(null);
    api
      .profile(handle)
      .then((p) => {
        setProfile(p);
        setLoading(false);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Không tải được hồ sơ.");
        setLoading(false);
      });
  }, [handle]);

  if (loading) {
    return <main className="center">Đang tải…</main>;
  }

  if (error || !profile) {
    return (
      <main className="center stack">
        <div className="card narrow stack" style={{ textAlign: "center" }}>
          <p className="error">{error ?? "Không tìm thấy người dùng."}</p>
          <Link href="/" className="btn">
            Về trang chủ
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="page stack">
      <div className="card stack">
        <div className="row" style={{ gap: "var(--xom-space-6)", alignItems: "flex-start" }}>
          <Avatar
            photoKey={profile.photoKey}
            displayName={profile.displayName}
            userId={profile.userId}
            size={96}
          />

          <div className="stack" style={{ flex: 1, gap: "var(--xom-space-1)" }}>
            <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
              <h1 style={{ margin: 0 }}>{profile.displayName}</h1>
              <span className="muted" style={{ fontSize: "var(--xom-text-sm)" }}>
                Cấp {profile.userLevel}
              </span>
            </div>
            <p className="muted" style={{ margin: 0, fontSize: "var(--xom-text-sm)" }}>
              @{profile.handle}
            </p>

            {profile.bio ? (
              <p style={{ marginTop: "var(--xom-space-3)", marginBottom: "var(--xom-space-2)" }}>
                {profile.bio}
              </p>
            ) : null}

            <div className="row muted" style={{ gap: "var(--xom-space-4)", fontSize: "var(--xom-text-sm)" }}>
              <span>
                <strong>{profile.followerCount}</strong> người theo dõi
              </span>
              <span>
                <strong>{profile.followingCount}</strong> đang theo dõi
              </span>
            </div>
          </div>
        </div>
      </div>
      <div>
        <Link href="/" className="btn">
          ← Về trang chủ
        </Link>
      </div>
    </main>
  );
}
