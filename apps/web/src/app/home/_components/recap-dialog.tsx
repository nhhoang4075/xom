"use client";

import { useQuery } from "@tanstack/react-query";
import type { Me, Post, RecapSource } from "@xom/protocol";
import { Dialog, Skeleton } from "@xom/ui";
import { FormError } from "#src/components/form-message.tsx";
import { RetryNotice } from "#src/components/retry-notice.tsx";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import type { FeedData } from "#src/lib/feed.ts";
import { RECAP_LABELS, recapDraftKey } from "#src/lib/recap.ts";
import { PostCard } from "./post-card.tsx";
import styles from "./recap-dialog.module.css";
import { RecapForm } from "./recap-form.tsx";

const feedOf = (post: Post): FeedData => ({
  pages: [{ items: [post], nextCursor: null }],
  pageParams: [undefined],
});

function PostedRecap({ postId, me }: { postId: string; me: Me }) {
  const key = ["recap-post", me.userId, postId];
  const posted = useQuery({
    queryKey: key,
    queryFn: async () => feedOf(await api.getPost(postId)),
    retry: 1,
  });
  const post = posted.data?.pages[0]?.items[0];
  return (
    <div className={styles.body}>
      <p className={styles.hint}>Buổi này đã có bài tóm tắt.</p>
      {posted.isPending ? <Skeleton variant="card" /> : null}
      {posted.isError ? (
        <RetryNotice
          message="Không tải được bài đăng"
          loading={posted.isFetching}
          onRetry={() => void posted.refetch()}
        />
      ) : null}
      {post ? <PostCard post={post} me={me} feedKey={key} /> : null}
    </div>
  );
}

function RecapContent({ source, me, onPosted }: { source: RecapSource; me: Me; onPosted: () => void }) {
  const draft = useQuery({
    queryKey: recapDraftKey(me.userId, source),
    queryFn: () => api.recapDraft(source),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
  if (draft.isPending) return <Skeleton variant="card" />;
  if (draft.isError) {
    const refused = draft.error instanceof ApiError && [403, 404].includes(draft.error.status);
    return refused ? (
      <FormError>Chỉ người có mặt trong buổi này mới mở được bản tóm tắt.</FormError>
    ) : (
      <RetryNotice
        message="Không tải được bản tóm tắt"
        loading={draft.isFetching}
        onRetry={() => void draft.refetch()}
      />
    );
  }
  return draft.data.postedPostId ? (
    <PostedRecap postId={draft.data.postedPostId} me={me} />
  ) : (
    <RecapForm draft={draft.data} me={me} onPosted={onPosted} />
  );
}

export function RecapDialog({ source, me, onClose }: { source: RecapSource; me: Me; onClose: () => void }) {
  return (
    <Dialog
      size="wide"
      title={RECAP_LABELS[source.kind]}
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <RecapContent key={`${source.kind}:${source.id}`} source={source} me={me} onPosted={onClose} />
    </Dialog>
  );
}
