"use client";

import type { Space } from "@xom/protocol";
import { Button, Card, Icon } from "@xom/ui";
import { ArrowRight, Star, Users } from "lucide-react";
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
  return (
    <Card as="article" padding="none" className={styles.card}>
      <div className={styles.body}>
        <div className={styles.head}>
          <Avatar userId={space.spaceId} displayName={space.name} photoKey={space.photoKey} size={64} />
          <div className={styles.titles}>
            <h2 className={styles.name} title={space.name}>
              {space.name}
            </h2>
            <div className={styles.meta}>
              <span>
                <Icon icon={Users} size={16} />
                {space.memberCount} thành viên
              </span>
              <span className={styles.online} data-active={space.onlineCount > 0}>
                {space.onlineCount} online
              </span>
            </div>
          </div>
        </div>
        {space.description ? <p className={styles.description}>{space.description}</p> : null}
        <div className={styles.actions}>
          <div className={styles.stats}>
            <span role="img" aria-label={`${space.stars.total} sao`}>
              <Star size={15} fill="currentColor" />
              {space.stars.total.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}
            </span>
            Cấp {space.spaceLevel}
          </div>
          {state === "member" ? (
            <Button variant="primary" size="sm" onClick={() => router.push(`/s/${space.spaceId}`)}>
              Vào xóm <Icon icon={ArrowRight} size={16} />
            </Button>
          ) : null}
          {state === "join" ? (
            <Button variant="accent" size="sm" loading={joining} onClick={() => onJoin(space.spaceId)}>
              Tham gia
            </Button>
          ) : null}
          {state === "approval" ? <JoinRequestAction spaceId={space.spaceId} size="sm" /> : null}
        </div>
      </div>
    </Card>
  );
}
