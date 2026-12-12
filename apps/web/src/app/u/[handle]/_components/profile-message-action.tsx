"use client";

import type { Profile } from "@xom/protocol";
import { Button, ButtonLink } from "@xom/ui";
import { buildProfileDirectMessageHref } from "#src/lib/direct-message-route.ts";
import styles from "./profile-header.module.css";

const DIRECT_MESSAGE_HINT_ID = "profile-direct-message-hint";

export function ProfileMessageAction({
  profile,
  canMessage,
}: {
  profile: Pick<Profile, "userId" | "sharedSpaces">;
  canMessage: boolean;
}) {
  const href = canMessage ? buildProfileDirectMessageHref(profile) : null;
  if (href) return <ButtonLink href={href}>Nhắn tin</ButtonLink>;

  const showHint = canMessage && profile.sharedSpaces.length === 0;
  return (
    <span className={styles.messageAction}>
      <Button disabled aria-describedby={showHint ? DIRECT_MESSAGE_HINT_ID : undefined}>
        Nhắn tin
      </Button>
      {showHint ? (
        <span id={DIRECT_MESSAGE_HINT_ID} className={styles.messageHint}>
          Hai bạn chưa chung xóm nào
        </span>
      ) : null}
    </span>
  );
}
