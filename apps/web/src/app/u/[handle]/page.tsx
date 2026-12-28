"use client";

import type { Profile } from "@xom/protocol";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { FollowListDialog } from "#src/components/follow-list-dialog.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { useAuth } from "#src/providers/auth.tsx";
import { ProfileHeader } from "./_components/profile-header.tsx";
import { ProfileTabs } from "./_components/profile-tabs.tsx";

export default function UserProfilePage() {
  const params = useParams<{ handle: string }>();
  const handle = params?.handle;
  const { me } = useAuth();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [isFollowed, setIsFollowed] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [dialogType, setDialogType] = useState<"followers" | "following" | "friends" | null>(null);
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
    <main className="page">
      <ProfileHeader
        profile={profile}
        isMe={isMe}
        friend={!isMe && currentFollowed && profile.followsMe === true}
        followerCount={displayFollowerCount}
        onFollowChange={setIsFollowed}
        onOpenFollowList={setDialogType}
      />
      <ProfileTabs key={profile.userId} userId={profile.userId} me={me} look={profile.look} />
      {dialogType && (
        <FollowListDialog type={dialogType} userId={profile.userId} onClose={closeFollowDialog} />
      )}
    </main>
  );
}
