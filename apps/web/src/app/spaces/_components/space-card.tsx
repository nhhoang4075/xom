"use client";

import type { Space } from "@xom/protocol";
import { Button, Card } from "@xom/ui";
import { useRouter } from "next/navigation";
import { Avatar } from "#src/components/avatar.tsx";
import { JoinRequestAction } from "#src/components/join-request-action.tsx";
import { joinStateOf } from "./join-state.ts";
import styles from "./space-card.module.css";

interface SpaceCardProps {
  space: Space;
  joining: boolean;
  onJoin: (spaceId: string) => void;
}

export function SpaceCard({ space, joining, onJoin }: SpaceCardProps) {
  const router = useRouter();
  const state = joinStateOf(space);
  const open = () => router.push(`/s/${space.spaceId}`);

  return (
    <Card as="article" className={styles.card}>
      <div className={styles.head}>
        <Avatar userId={space.spaceId} displayName={space.name} photoKey={space.photoKey} size={40} />
        <div className={styles.titles}>
          <h2 className={styles.name}>{space.name}</h2>
          <span className={styles.meta}>
            {space.memberCount} thành viên · {space.onlineCount} đang online
          </span>
        </div>
      </div>
      {space.description ? <p className={styles.description}>{space.description}</p> : null}
      <div className={styles.actions}>
        {state === "member" ? (
          <Button variant="primary" size="sm" onClick={open}>
            Vào xóm
          </Button>
        ) : null}
        {state === "join" ? (
          <>
            <Button variant="accent" size="sm" loading={joining} onClick={() => onJoin(space.spaceId)}>
              Tham gia
            </Button>
            <Button size="sm" onClick={open}>
              Vào xem
            </Button>
          </>
        ) : null}
        {state === "approval" ? (
          <>
            <JoinRequestAction spaceId={space.spaceId} size="sm" />
            <Button size="sm" onClick={open}>
              Vào xem
            </Button>
          </>
        ) : null}
      </div>
    </Card>
  );
}
