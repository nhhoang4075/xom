"use client";

import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, Card, CardTray, EmptyState, Field, Icon, Skeleton } from "@xom/ui";
import { ChevronDown, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FormError } from "#src/components/form-message.tsx";
import page from "#src/components/page.module.css";
import { Soon } from "#src/components/soon.tsx";
import { useDebouncedValue } from "#src/hooks/use-debounced-value.ts";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { useToast } from "#src/providers/toast.tsx";
import styles from "./explore.module.css";
import { SpaceCard } from "./space-card.tsx";

const SEARCH_DELAY_MS = 300;

export function Explore() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [text, setText] = useState("");
  const q = useDebouncedValue(text.trim(), SEARCH_DELAY_MS);
  const spaces = useInfiniteQuery({
    queryKey: ["spaces", "discover", q],
    queryFn: ({ pageParam }) => api.discoverSpaces(pageParam, q),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: 1,
  });
  const join = useMutation({
    mutationFn: (spaceId: string) => api.joinSpace(spaceId),
    onSuccess: () => {
      toast.success("Bạn đã tham gia xóm");
      void queryClient.invalidateQueries({ queryKey: ["spaces"] });
      void queryClient.invalidateQueries({ queryKey: ["me", "spaces"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Không tham gia được, thử lại sau");
    },
  });
  const items = spaces.data?.pages.flatMap((result) => result.items) ?? [];

  return (
    <main className={page.page}>
      <div className={page.stack}>
        <p className={page.eyebrow}>Khám phá</p>
        <h1 className={page.title4xl}>Tìm một xóm để ghé thăm</h1>
      </div>
      <div className={styles.filters}>
        <div className={styles.search}>
          <Field
            className={styles.field}
            type="search"
            label="Tìm xóm"
            hideLabel
            maxLength={100}
            placeholder="Tìm theo tên xóm"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </div>
        <Soon>
          <button type="button" className={`${styles.chip} ${styles.on}`} disabled>
            Mẫu xóm: Tất cả
            <Icon icon={ChevronDown} size={16} />
          </button>
        </Soon>
        <Soon>
          <button type="button" className={styles.chip} disabled>
            Đông người
          </button>
        </Soon>
        <Soon>
          <button type="button" className={styles.chip} disabled>
            Có sự kiện tuần này
          </button>
        </Soon>
      </div>
      {spaces.isPending ? (
        <div className={styles.grid} aria-busy>
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </div>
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
        <CardTray>
          <Card>
            <EmptyState
              illustration={<Icon icon={Search} size={24} />}
              message={
                q ? "Không có xóm nào khớp. Thử từ khác hoặc tạo xóm mới" : "Chưa có xóm công khai nào"
              }
              action={{ label: "Tạo xóm", onClick: () => router.push("/spaces/new") }}
            />
          </Card>
        </CardTray>
      ) : null}
      {items.length > 0 ? (
        <div className={styles.grid}>
          {items.map((space) => (
            <SpaceCard
              key={space.spaceId}
              space={space}
              joining={join.isPending && join.variables === space.spaceId}
              onJoin={(spaceId) => join.mutate(spaceId)}
            />
          ))}
        </div>
      ) : null}
      {spaces.hasNextPage ? (
        <Button loading={spaces.isFetchingNextPage} onClick={() => void spaces.fetchNextPage()}>
          Xem thêm
        </Button>
      ) : null}
    </main>
  );
}
