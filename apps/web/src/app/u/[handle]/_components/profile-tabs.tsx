"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { getWearable } from "@xom/core/catalog/wearables";
import type { Me } from "@xom/protocol";
import { Button, Card, EmptyState, Icon, Skeleton, Tabs } from "@xom/ui";
import { Backpack, House, Newspaper } from "lucide-react";
import Link from "next/link";
import { PostCard } from "#src/app/home/_components/post-card.tsx";
import { Avatar } from "#src/components/avatar.tsx";
import { PhotoGrid } from "#src/components/photo-grid.tsx";
import { PostPhoto } from "#src/components/post-photo.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import styles from "./profile-tabs.module.css";

type Props = { userId: string; me: Me | null | undefined };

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
      {posts.isPending ? <Skeleton /> : null}
      {posts.isError ? (
        <Button onClick={() => void posts.refetch()}>Không tải được bài đăng. Thử lại</Button>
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
    <div className={styles.grid}>
      {spaces.isPending ? <Skeleton /> : null}
      {spaces.isError ? (
        <Button onClick={() => void spaces.refetch()}>Không tải được xóm. Thử lại</Button>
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

function ProfileItems({ userId, me }: Props) {
  const items = useQuery({
    queryKey: ["profile-items", userId, me?.userId ?? "anonymous"],
    queryFn: () => api.userItems(userId),
    enabled: me !== undefined,
  });
  return (
    <div className={styles.list}>
      {items.isPending ? <Skeleton /> : null}
      {items.isError ? (
        <Button onClick={() => void items.refetch()}>Không tải được bộ sưu tập. Thử lại</Button>
      ) : null}
      {items.isSuccess && !items.data.items.length ? (
        <EmptyState illustration={<Icon icon={Backpack} size={24} />} message="Chưa có đồ nào" />
      ) : null}
      {items.data?.items.map(({ itemKey }) => (
        <Card key={itemKey}>
          <div className={styles.item}>
            <Icon icon={Backpack} size={24} />
            {getWearable(itemKey)?.name ?? itemKey}
          </div>
        </Card>
      ))}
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
