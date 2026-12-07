"use client";

import { useQuery } from "@tanstack/react-query";
import { Badge, Button, Card, CardTray, EmptyState, Icon, Skeleton } from "@xom/ui";
import { House } from "lucide-react";
import { useRouter } from "next/navigation";
import { FormError } from "#src/components/form-message.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import styles from "./my-spaces.module.css";

export function MySpaces({ userId, onCreate }: { userId: string; onCreate: () => void }) {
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
    <section className={styles.section} aria-labelledby="my-spaces" aria-busy={spaces.isPending}>
      <div className={styles.head}>
        <h1 id="my-spaces" className={styles.title}>
          Xóm của tôi
        </h1>
        {items.length > 0 ? (
          <Button variant="primary" onClick={onCreate}>
            Tạo xóm
          </Button>
        ) : null}
      </div>

      {spaces.isError ? (
        <div className={styles.error}>
          <FormError>Không tải được danh sách xóm.</FormError>
          <Button loading={spaces.isFetching} onClick={() => void spaces.refetch()}>
            Thử lại
          </Button>
        </div>
      ) : null}

      {spaces.isPending ? (
        <CardTray>
          <Skeleton variant="card" />
          <Skeleton variant="card" />
        </CardTray>
      ) : null}

      {spaces.isSuccess && items.length === 0 ? (
        <EmptyState
          illustration={<Icon icon={House} size={24} />}
          message="Bạn chưa ở trong xóm nào. Tạo xóm mới hoặc nhập mã mời."
          action={{ label: "Tạo xóm", onClick: onCreate }}
        />
      ) : null}

      {items.length > 0 ? (
        <CardTray>
          {items.map(({ space, memberSettings }) => (
            <Card as="article" key={space.spaceId} className={styles.space}>
              <div>
                <div className={styles.name}>
                  <strong>{space.name}</strong>
                  {memberSettings.pinned ? <Badge>Đã ghim</Badge> : null}
                </div>
                <span className={styles.meta}>{space.memberCount} thành viên</span>
              </div>
              <Button onClick={() => router.push(`/s/${space.spaceId}`)}>Vào xóm</Button>
            </Card>
          ))}
        </CardTray>
      ) : null}
    </section>
  );
}
