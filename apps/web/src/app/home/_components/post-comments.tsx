"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import type { Comment, Me } from "@xom/protocol";
import { Button, Field, Skeleton } from "@xom/ui";
import { type FormEvent, useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { FormError } from "#src/components/form-message.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { reactionSummaryLabel } from "#src/lib/feed.ts";
import { formatRelativeDate } from "#src/lib/relative-date.ts";
import styles from "./post-comments.module.css";

type Outgoing = { localId: string; text: string; failed: boolean; saved: Comment | null };

export function PostComments({ postId, me, onAdded }: { postId: string; me: Me; onAdded: () => void }) {
  const [text, setText] = useState("");
  const [outgoing, setOutgoing] = useState<Outgoing[]>([]);
  const comments = useInfiniteQuery({
    queryKey: ["comments", "post", postId],
    queryFn: ({ pageParam }) => api.listComments("post", postId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: 1,
  });
  const loaded = comments.data?.pages.flatMap((page) => page.items) ?? [];
  const loadedIds = new Set(loaded.map((comment) => comment.commentId));
  const update = (localId: string, patch: Partial<Outgoing>) =>
    setOutgoing((list) => list.map((item) => (item.localId === localId ? { ...item, ...patch } : item)));

  async function send(localId: string, body: string) {
    update(localId, { failed: false });
    try {
      const saved = await api.createComment({ targetKind: "post", targetId: postId, text: body });
      update(localId, { saved });
      onAdded();
    } catch {
      update(localId, { failed: true });
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = text.trim();
    if (!body) return;
    const localId = crypto.randomUUID();
    setOutgoing((list) => [...list, { localId, text: body, failed: false, saved: null }]);
    setText("");
    void send(localId, body);
  }

  return (
    <section className={styles.comments} aria-label="Bình luận">
      {comments.isPending ? <Skeleton /> : null}
      {comments.isError ? (
        <>
          <FormError>Không tải được bình luận</FormError>
          <Button size="sm" loading={comments.isFetching} onClick={() => void comments.refetch()}>
            Thử lại
          </Button>
        </>
      ) : null}
      {loaded.map((comment) => (
        <Line key={comment.commentId} author={comment.author} text={comment.text}>
          {formatRelativeDate(comment.createdAt)}
          {reactionSummaryLabel(comment.reactionSummary) ? (
            <span> · {reactionSummaryLabel(comment.reactionSummary)}</span>
          ) : null}
        </Line>
      ))}
      {comments.hasNextPage ? (
        <Button size="sm" loading={comments.isFetchingNextPage} onClick={() => void comments.fetchNextPage()}>
          Xem thêm bình luận
        </Button>
      ) : null}
      {outgoing
        .filter((item) => !item.saved || !loadedIds.has(item.saved.commentId))
        .map((item) => (
          <Line key={item.localId} author={me} text={item.text} pending={!item.saved}>
            {item.failed ? (
              <button
                type="button"
                className={styles.resend}
                onClick={() => void send(item.localId, item.text)}
              >
                Chưa gửi được · Gửi lại
              </button>
            ) : item.saved ? (
              <>
                {formatRelativeDate(item.saved.createdAt)}
                {reactionSummaryLabel(item.saved.reactionSummary) ? (
                  <span> · {reactionSummaryLabel(item.saved.reactionSummary)}</span>
                ) : null}
              </>
            ) : (
              "Đang gửi"
            )}
          </Line>
        ))}
      <form className={styles.form} onSubmit={submit}>
        <Field
          className={styles.input}
          label="Viết bình luận"
          hideLabel
          placeholder="Viết bình luận"
          maxLength={2000}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <Button type="submit" size="sm" disabled={!text.trim()}>
          Gửi
        </Button>
      </form>
    </section>
  );
}

function Line({
  author,
  text,
  pending,
  children,
}: {
  author: Comment["author"] | Me;
  text: string;
  pending?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={styles.line} data-pending={pending || undefined}>
      <Avatar userId={author.userId} displayName={author.displayName} photoKey={author.photoKey} size={24} />
      <div className={styles.body}>
        <div className={styles.bubble}>
          <strong>{author.displayName}</strong>
          <span className={styles.text}>{text}</span>
        </div>
        <span className={styles.meta}>{children}</span>
      </div>
    </div>
  );
}
