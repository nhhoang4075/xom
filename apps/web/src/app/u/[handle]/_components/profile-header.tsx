"use client";

import type { Profile } from "@xom/protocol";
import { Badge, Button, Icon } from "@xom/ui";
import { Flame, Users } from "lucide-react";
import { Avatar } from "#src/components/avatar.tsx";
import { LookFigure } from "#src/components/look-figure.tsx";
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
        {profile.affiliation ? <p className={styles.affiliation}>{profile.affiliation}</p> : null}
        {profile.skills.length > 0 ? (
          <ul className={styles.skills} aria-label="Kỹ năng">
            {profile.skills.map((skill) => (
              <li key={skill}>{skill}</li>
            ))}
          </ul>
        ) : null}
        <div className={styles.levelProgress}>
          <div className={styles.levelLabel}>
            <Badge tone="accent">Cấp {profile.userLevel}</Badge>
            <span className={styles.xpLabel}>
              {profile.xpToNextLevel === null
                ? "Đã đạt cấp tối đa"
                : `${profile.xpInLevel} / ${profile.xpToNextLevel} XP`}
            </span>
          </div>
          <div
            className={styles.xpTrack}
            role="progressbar"
            aria-label="Tiến độ XP"
            aria-valuemin={0}
            aria-valuemax={profile.xpToNextLevel ?? 1}
            aria-valuenow={
              profile.xpToNextLevel === null ? 1 : Math.min(profile.xpInLevel, profile.xpToNextLevel)
            }
          >
            <span
              className={styles.xpFill}
              style={{
                width:
                  profile.xpToNextLevel === null
                    ? "100%"
                    : `${Math.min(100, (profile.xpInLevel / profile.xpToNextLevel) * 100)}%`,
              }}
            />
          </div>
        </div>
        <div className={styles.stats}>
          <div className={`${styles.stat} ${profile.streak.alive ? "" : styles.streakInactive}`}>
            <strong className={styles.statValue}>
              <Icon icon={Flame} size={16} /> {profile.streak.current}
            </strong>
            <span className={styles.statLabel}>ngày liên tiếp</span>
          </div>
          <button type="button" className={styles.stat} onClick={() => onOpenFollowList("followers")}>
            <strong className={styles.statValue}>{followerCount}</strong>
            <span className={styles.statLabel}>người theo dõi</span>
          </button>
          <button type="button" className={styles.stat} onClick={() => onOpenFollowList("following")}>
            <strong className={styles.statValue}>{profile.followingCount}</strong>
            <span className={styles.statLabel}>đang theo dõi</span>
          </button>
        </div>
        <div className={styles.actions}>
          {isMe ? null : (
            <>
              <FollowButton
                targetUserId={profile.userId}
                initialFollowedByMe={Boolean(profile.followedByMe)}
                isMe={isMe}
                onFollowChange={onFollowChange}
              />
              <ProfileMessageAction profile={profile} canMessage={canMessage} />
            </>
          )}
          <Button onClick={() => onOpenFollowList("friends")}>
            <Icon icon={Users} size={16} /> Bạn bè
          </Button>
        </div>
      </div>
      <div className={styles.character} role="img" aria-label="Nhân vật">
        <LookFigure look={profile.look} crop={WHOLE_FIGURE} className={styles.figure} />
      </div>
    </section>
  );
}
