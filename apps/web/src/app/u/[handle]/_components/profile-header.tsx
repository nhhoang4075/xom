"use client";

import type { Profile } from "@xom/protocol";
import { Badge, Icon } from "@xom/ui";
import { Flame } from "lucide-react";
import { Avatar } from "#src/components/avatar.tsx";
import { LookFigure } from "#src/components/look-figure.tsx";
import { Soon } from "#src/components/soon.tsx";
import { FollowButton } from "./follow-button.tsx";
import styles from "./profile-header.module.css";
import { ProfileMessageAction } from "./profile-message-action.tsx";

const WHOLE_FIGURE = { top: 8, height: 56 };

export function ProfileHeader({
  profile,
  isMe,
  canMessage,
  followerCount,
  onFollowChange,
  onOpenFollowList,
}: {
  profile: Profile;
  isMe: boolean;
  canMessage: boolean;
  followerCount: number;
  onFollowChange: (followed: boolean) => void;
  onOpenFollowList: (type: "followers" | "following" | "friends") => void;
}) {
  return (
    <section className={styles.header}>
      <Avatar
        photoKey={profile.photoKey}
        displayName={profile.displayName}
        userId={profile.userId}
        size={96}
      />
      <div className={styles.body}>
        <h1 className={styles.name}>{profile.displayName}</h1>
        <span className={styles.handle}>@{profile.handle}</span>
        {profile.bio ? <p className={styles.bio}>{profile.bio}</p> : null}
        <div className={styles.stats}>
          <Badge tone="accent">Cấp {profile.userLevel}</Badge>
          <Soon>
            <span className={styles.stat}>
              <Icon icon={Flame} size={16} /> — ngày
            </span>
          </Soon>
          <button type="button" className={styles.stat} onClick={() => onOpenFollowList("followers")}>
            <strong>{followerCount}</strong> người theo dõi
          </button>
          <button type="button" className={styles.stat} onClick={() => onOpenFollowList("following")}>
            <strong>{profile.followingCount}</strong> đang theo dõi
          </button>
          <button type="button" className={styles.stat} onClick={() => onOpenFollowList("friends")}>
            Bạn bè
          </button>
        </div>
        {isMe ? null : (
          <div className={styles.actions}>
            <FollowButton
              targetUserId={profile.userId}
              initialFollowedByMe={Boolean(profile.followedByMe)}
              isMe={isMe}
              onFollowChange={onFollowChange}
            />
            <ProfileMessageAction profile={profile} canMessage={canMessage} />
          </div>
        )}
      </div>
      <div className={styles.character} role="img" aria-label="Nhân vật">
        <LookFigure look={profile.look} crop={WHOLE_FIGURE} className={styles.figure} />
      </div>
    </section>
  );
}
