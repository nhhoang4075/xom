"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import type { Me } from "@xom/protocol";
import { Button, Card, EmptyState, Icon, Skeleton } from "@xom/ui";
import { House } from "lucide-react";
import { useRouter } from "next/navigation";
import { FormError } from "#src/components/form-message.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { countNewPosts } from "#src/lib/feed.ts";
import styles from "./feed.module.css";
import { PostCard } from "./post-card.tsx";
import { PostComposer } from "./post-composer.tsx";
import { RecapDrafts } from "./recap-drafts.tsx";
import { StartCards } from "./start-cards.tsx";

export const NEW_POSTS_POLL_MS = 3000;

export function Feed({ me }: { me: Me }) {
  const router = useRouter();
  const feedKey = ["feed", me.userId];
  const spaces = useQuery({ queryKey: ["me", "spaces", me.userId], queryFn: () => api.mySpaces(), retry: 1 });
  const feed = useInfiniteQuery({
    queryKey: feedKey,
    queryFn: ({ pageParam }) => api.feed(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 1,
  });
  const latest = useQuery({
    queryKey: ["feed-latest", me.userId],
    queryFn: () => api.feed(),
    enabled: feed.isSuccess,
    refetchInterval: NEW_POSTS_POLL_MS,
    retry: false,
  });
  const posts = feed.data?.pages.flatMap((page) => page.items) ?? [];
  const fresh = feed.isSuccess ? countNewPosts(posts, latest.data?.items ?? []) : 0;
  const spaceNames = new Map(spaces.data?.items.map(({ space }) => [space.spaceId, space.name]));

  async function showNewPosts() {
    await feed.refetch();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <section className={styles.feed} aria-label="Bảng tin">
      {spaces.data?.items.length === 0 ? <StartCards /> : null}
      <PostComposer
        me={me}
        feedKey={feedKey}
        spaces={
          spaces.data?.items.map(({ space }) => space).filter((space) => space.myRole !== "guest") ?? []
        }
      />
      <RecapDrafts me={me} />
      {fresh > 0 ? (
        <Button
          variant="primary"
          className={styles.fresh}
          loading={feed.isRefetching}
          onClick={() => void showNewPosts()}
        >
          Có {fresh} bài mới
        </Button>
      ) : null}
      {feed.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </>
      ) : null}
      {feed.isError && posts.length === 0 ? (
        <Card>
          <FormError>Không tải được bảng tin</FormError>
          <Button loading={feed.isFetching} onClick={() => void feed.refetch()}>
            Thử lại
          </Button>
        </Card>
      ) : null}
      {feed.isSuccess && posts.length === 0 ? (
        <Card>
          <EmptyState
            illustration={<Icon icon={House} size={24} />}
            message="Theo dõi bạn bè hoặc một xóm để thấy bài ở đây"
            action={{ label: "Khám phá xóm", onClick: () => router.push("/spaces") }}
          />
        </Card>
      ) : null}
      {posts.map((post) => (
        <PostCard
          key={post.postId}
          post={post}
          me={me}
          feedKey={feedKey}
          spaceName={post.spaceId ? spaceNames.get(post.spaceId) : undefined}
        />
      ))}
      {feed.hasNextPage ? (
        <Button loading={feed.isFetchingNextPage} onClick={() => void feed.fetchNextPage()}>
          Xem thêm
        </Button>
      ) : null}
      {feed.isSuccess && posts.length > 0 && !feed.hasNextPage ? (
        <p className={styles.end}>Bạn đã xem hết</p>
      ) : null}
    </section>
  );
}
