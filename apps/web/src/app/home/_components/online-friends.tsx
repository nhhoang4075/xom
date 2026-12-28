"use client";

import { useQuery } from "@tanstack/react-query";
import { EmptyState, Icon, Skeleton } from "@xom/ui";
import { Users } from "lucide-react";
import Link from "next/link";
import { Avatar } from "#src/components/avatar.tsx";
import page from "#src/components/page.module.css";
import { RetryNotice } from "#src/components/retry-notice.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import styles from "./online-friends.module.css";

export const ONLINE_FRIENDS_POLL_MS = 4000;

export function OnlineFriends({ userId }: { userId: string }) {
  const query = useQuery({
    queryKey: ["online-friends", userId],
    queryFn: () => api.onlineFriends(),
    refetchInterval: ONLINE_FRIENDS_POLL_MS,
  });

  if (query.isPending) return <Skeleton />;
  if (query.isError)
    return (
      <RetryNotice
        message="Không tải được danh sách online"
        loading={query.isFetching}
        onRetry={() => void query.refetch()}
      />
    );
  if (query.data.items.length === 0)
    return <EmptyState illustration={<Icon icon={Users} size={24} />} message="Chưa có bạn bè nào online" />;
  return (
    <ul className={styles.list}>
      {query.data.items.map(({ user, spaceId, spaceName }) => (
        <li key={user.userId}>
          <Link href={spaceId ? `/s/${spaceId}` : `/u/${user.handle}`} className={styles.friend}>
            <span className={styles.avatar}>
              <Avatar
                userId={user.userId}
                photoKey={user.photoKey}
                displayName={user.displayName}
                size={40}
              />
              <span className={styles.dot} aria-hidden="true" />
            </span>
            <span className={styles.text}>
              <span className={`${styles.line} ${styles.name}`}>{user.displayName}</span>
              {spaceName ? (
                <span className={`${styles.line} ${page.small} ${page.muted}`}>Đang ở {spaceName}</span>
              ) : null}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
