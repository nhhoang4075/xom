"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { getWearable, type LookLayer } from "@xom/core/catalog/wearables";
import type { Look, Me } from "@xom/protocol";
import { Button, Card, EmptyState, Icon, SegmentedControl, Skeleton, Tabs } from "@xom/ui";
import { Backpack, House, Newspaper } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PostCard } from "#src/app/home/_components/post-card.tsx";
import { Avatar } from "#src/components/avatar.tsx";
import { FormError } from "#src/components/form-message.tsx";
import { LookFigure } from "#src/components/look-figure.tsx";
import { PhotoGrid } from "#src/components/photo-grid.tsx";
import { PostPhoto } from "#src/components/post-photo.tsx";
import { PAID_LAYERS } from "#src/components/wearable-shop/look-layers.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { withStyle } from "#src/lib/look/look-options.ts";
import { HEAD_CROP } from "#src/lib/look/portrait.ts";
import styles from "./profile-tabs.module.css";

const FULL_CROP = { top: 8, height: 56 };

type Props = { userId: string; me: Me | null | undefined; look: Look };

function ProfilePosts({ userId, me }: Props) {
  const key = ["profile-posts", userId, me?.userId ?? "anonymous"];
  const posts = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }) => api.userPosts(userId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: me !== undefined,
  });
  const list = posts.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <div className={styles.list}>
      {posts.isPending ? <Skeleton variant="card" /> : null}
      {posts.isError ? (
        <div className={styles.error}>
          <FormError>Không tải được bài đăng</FormError>
          <Button loading={posts.isFetching} onClick={() => void posts.refetch()}>
            Thử lại
          </Button>
        </div>
      ) : null}
      {posts.isSuccess && !list.length ? (
        <EmptyState illustration={<Icon icon={Newspaper} size={24} />} message="Chưa có bài đăng" />
      ) : null}
      {list.map((post) =>
        me ? (
          <PostCard key={post.postId} post={post} me={me} feedKey={key} />
        ) : (
          <Card key={post.postId}>
            <p className={styles.postText}>{post.text}</p>
            {post.photoKeys.length > 0 ? (
              <PhotoGrid count={post.photoKeys.length}>
                {post.photoKeys.map((photoKey, index) => (
                  <div key={photoKey}>
                    <PostPhoto photoKey={photoKey} alt={`Ảnh bài đăng ${index + 1}`} />
                  </div>
                ))}
              </PhotoGrid>
            ) : null}
            <time dateTime={post.createdAt}>{new Date(post.createdAt).toLocaleString("vi-VN")}</time>
          </Card>
        ),
      )}
      {posts.hasNextPage ? (
        <Button loading={posts.isFetchingNextPage} onClick={() => void posts.fetchNextPage()}>
          Xem thêm
        </Button>
      ) : null}
    </div>
  );
}

function ProfileSpaces({ userId, me }: Props) {
  const spaces = useInfiniteQuery({
    queryKey: ["profile-spaces", userId, me?.userId ?? "anonymous"],
    queryFn: ({ pageParam }) => api.userSpaces(userId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: me !== undefined,
  });
  const list = spaces.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <div className={styles.spaceGrid}>
      {spaces.isPending ? (
        <>
          <Skeleton variant="tile" className={styles.skeletonTile} />
          <Skeleton variant="tile" className={styles.skeletonTile} />
        </>
      ) : null}
      {spaces.isError ? (
        <div className={styles.error}>
          <FormError>Không tải được xóm</FormError>
          <Button loading={spaces.isFetching} onClick={() => void spaces.refetch()}>
            Thử lại
          </Button>
        </div>
      ) : null}
      {spaces.isSuccess && !list.length ? (
        <EmptyState illustration={<Icon icon={House} size={24} />} message="Chưa có xóm công khai" />
      ) : null}
      {list.map((space) => (
        <Card key={space.spaceId} className={styles.spaceCard}>
          <Link className={styles.spaceLink} href={`/s/${space.spaceId}`}>
            <Avatar userId={space.spaceId} displayName={space.name} photoKey={space.photoKey} size={40} />
            <span>{space.name}</span>
          </Link>
        </Card>
      ))}
      {spaces.hasNextPage ? (
        <Button loading={spaces.isFetchingNextPage} onClick={() => void spaces.fetchNextPage()}>
          Xem thêm
        </Button>
      ) : null}
    </div>
  );
}

function ProfileItems({ userId, me, look }: Props) {
  const [layer, setLayer] = useState<LookLayer>("hair");
  const items = useQuery({
    queryKey: ["profile-items", userId, me?.userId ?? "anonymous"],
    queryFn: () => api.userItems(userId),
    enabled: me !== undefined,
  });
  const owned = (items.data?.items ?? []).flatMap(({ itemKey }) => {
    const wearable = getWearable(itemKey);
    return wearable && wearable.layer === layer ? [wearable] : [];
  });
  return (
    <div className={styles.list}>
      <SegmentedControl<LookLayer>
        label="Loại đồ"
        value={layer}
        onValueChange={setLayer}
        options={PAID_LAYERS}
      />
      {items.isPending ? (
        <div className={styles.grid}>
          <Skeleton variant="tile" className={styles.skeletonTile} />
          <Skeleton variant="tile" className={styles.skeletonTile} />
          <Skeleton variant="tile" className={styles.skeletonTile} />
          <Skeleton variant="tile" className={styles.skeletonTile} />
        </div>
      ) : null}
      {items.isError ? (
        <div className={styles.error}>
          <FormError>Không tải được bộ sưu tập</FormError>
          <Button loading={items.isFetching} onClick={() => void items.refetch()}>
            Thử lại
          </Button>
        </div>
      ) : null}
      {items.isSuccess && !owned.length ? (
        <EmptyState illustration={<Icon icon={Backpack} size={24} />} message="Chưa có đồ nào ở loại này" />
      ) : null}
      {owned.length ? (
        <div className={styles.grid}>
          {owned.map((wearable) => (
            <Card key={wearable.itemKey} className={styles.itemCard}>
              <LookFigure
                look={withStyle(look, wearable.layer, wearable)}
                crop={wearable.layer === "outfit" ? FULL_CROP : HEAD_CROP}
                className={styles.itemFigure}
              />
              <span className={styles.itemName}>{wearable.name}</span>
            </Card>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function ProfileTabs(props: Props) {
  return (
    <div className={styles.tabs}>
      <Tabs
        label="Nội dung hồ sơ"
        items={[
          { value: "posts", label: "Bài đăng", content: <ProfilePosts {...props} /> },
          { value: "spaces", label: "Xóm", content: <ProfileSpaces {...props} /> },
          { value: "items", label: "Bộ sưu tập", content: <ProfileItems {...props} /> },
        ]}
      />
    </div>
  );
}
