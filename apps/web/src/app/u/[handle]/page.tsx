"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, type ProfileDto } from "#src/lib/api.ts";

/** Trang hồ sơ công khai `/u/:handle` (S5). */
export default function UserProfilePage() {
  const params = useParams<{ handle: string }>();
  const handle = params?.handle;
  const [profile, setProfile] = useState<ProfileDto | null>(null);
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

  const initial = profile.displayName.trim().charAt(0).toUpperCase() || "?";

  return (
    <main className="page stack">
      <div className="card stack">
        <div className="row" style={{ gap: "var(--xom-space-6)", alignItems: "flex-start" }}>
          {profile.photoKey ? (
            <img
              src={`/photos/${profile.photoKey}`}
              alt={profile.displayName}
              style={{
                width: 96,
                height: 96,
                borderRadius: "var(--xom-radius-full, 9999px)",
                objectFit: "cover",
              }}
            />
          ) : (
            <div
              style={{
                width: 96,
                height: 96,
                borderRadius: "var(--xom-radius-full, 9999px)",
                background: "var(--xom-color-accent)",
                color: "var(--xom-color-on-accent)",
                display: "grid",
                placeItems: "center",
                fontSize: "var(--xom-text-2xl)",
                fontWeight: "bold",
                flexShrink: 0,
              }}
            >
              {initial}
            </div>
          )}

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
