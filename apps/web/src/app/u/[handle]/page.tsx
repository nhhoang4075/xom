"use client";

import type { Profile } from "@xom/protocol";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { useAuth } from "#src/providers/auth.tsx";
import { FollowButton } from "./_components/follow-button.tsx";
import { FollowListDialog } from "./_components/follow-list-dialog.tsx";

/** Trang hồ sơ công khai `/u/:handle` (S5). */
export default function UserProfilePage() {
  const params = useParams<{ handle: string }>();
  const handle = params?.handle;
  const { me } = useAuth();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [isFollowed, setIsFollowed] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal danh sách followers / following
  const [dialogType, setDialogType] = useState<"followers" | "following" | null>(null);
  const closeFollowDialog = useCallback(() => setDialogType(null), []);

  useEffect(() => {
    if (!handle) return;
    setLoading(true);
    setError(null);
    api
      .profile(handle)
      .then((p) => {
        setProfile(p);
        setIsFollowed(p.followedByMe ?? false);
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

  const isMe = me ? me.userId === profile.userId : false;
  const currentFollowed = isFollowed ?? Boolean(profile.followedByMe);
  const displayFollowerCount =
    profile.followerCount + (currentFollowed ? 1 : 0) - (profile.followedByMe ? 1 : 0);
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

            <div
              className="row muted"
              style={{
                gap: "var(--xom-space-4)",
                fontSize: "var(--xom-text-sm)",
                alignItems: "center",
                marginTop: "var(--xom-space-2)",
              }}
            >
              <button
                type="button"
                style={{
                  background: "none",
                  border: "none",
                  padding: 0,
                  cursor: "pointer",
                  color: "inherit",
                  font: "inherit",
                }}
                onClick={() => setDialogType("followers")}
              >
                <strong>{displayFollowerCount}</strong> người theo dõi
              </button>
              <button
                type="button"
                style={{
                  background: "none",
                  border: "none",
                  padding: 0,
                  cursor: "pointer",
                  color: "inherit",
                  font: "inherit",
                }}
                onClick={() => setDialogType("following")}
              >
                <strong>{profile.followingCount}</strong> đang theo dõi
              </button>

              <FollowButton
                targetUserId={profile.userId}
                initialFollowedByMe={Boolean(profile.followedByMe)}
                isMe={isMe}
                onFollowChange={setIsFollowed}
              />
            </div>
          </div>
        </div>
      </div>

      <div>
        <Link href="/" className="btn">
          ← Về trang chủ
        </Link>
      </div>

      {dialogType && (
        <FollowListDialog type={dialogType} userId={profile.userId} onClose={closeFollowDialog} />
      )}
    </main>
  );
}
