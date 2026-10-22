"use client";

import { useQuery } from "@tanstack/react-query";
import { Button, EmptyState, Icon, ProfilePhoto, Skeleton } from "@xom/ui";
import { House, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormError } from "#src/components/form-message.tsx";
import page from "#src/components/page.module.css";
import { SpacePinnedBadge } from "#src/components/space-pinned-badge.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { InviteEntry } from "./invite-entry.tsx";
import styles from "./space-list.module.css";

export function SpaceList({ userId }: { userId: string }) {
  const router = useRouter();
  const spaces = useQuery({
    queryKey: ["me", "spaces", userId],
    queryFn: () => api.mySpaces(),
    staleTime: 0,
    retry: 1,
  });
  const items = [...(spaces.data?.items ?? [])].sort(
    (a, b) => Number(b.memberSettings.pinned) - Number(a.memberSettings.pinned),
  );

  return (
    <nav className={styles.nav} aria-label="Xóm của tôi" aria-busy={spaces.isPending}>
      <span className={`${page.eyebrow} ${styles.heading}`}>Xóm của tôi</span>
      {spaces.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </>
      ) : null}
      {spaces.isError ? (
        <>
          <FormError>Không tải được danh sách xóm</FormError>
          <Button loading={spaces.isFetching} onClick={() => void spaces.refetch()}>
            Thử lại
          </Button>
        </>
      ) : null}
      {spaces.isSuccess && items.length === 0 ? (
        <EmptyState
          illustration={<Icon icon={House} size={24} />}
          message="Bạn chưa ở trong xóm nào"
          action={{ label: "Tạo xóm", onClick: () => router.push("/spaces/new") }}
        />
      ) : null}
      {items.map(({ space, memberSettings }) => (
        <Link key={space.spaceId} href={`/s/${space.spaceId}`} className={styles.item}>
          <ProfilePhoto userId={space.spaceId} name={space.name} size={24} />
          <span className={styles.name}>{space.name}</span>
          <SpacePinnedBadge pinned={memberSettings.pinned} />
          <span className={styles.count} title={`${space.memberCount} thành viên`}>
            {space.memberCount}
          </span>
        </Link>
      ))}
      {items.length > 0 ? (
        <Link href="/spaces/new" className={styles.item}>
          <Icon icon={Plus} size={16} />
          Tạo xóm
        </Link>
      ) : null}
      <InviteEntry />
    </nav>
  );
}
