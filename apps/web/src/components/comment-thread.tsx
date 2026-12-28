"use client";

import { type InfiniteData, useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import type { Comment, Me } from "@xom/protocol";
import { Button, ConfirmDialog, Field, Icon, Menu, Skeleton } from "@xom/ui";
import { ArrowUp, Ellipsis, Trash2 } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Avatar } from "#src/components/avatar.tsx";
import { FormError } from "#src/components/form-message.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { reactionSummaryLabel } from "#src/lib/feed.ts";
import { formatRelativeDate } from "#src/lib/relative-date.ts";
import styles from "./comment-thread.module.css";

type CommentPage = { items: Comment[]; nextCursor: string | null };

type Outgoing = { localId: string; text: string; failed: boolean; saved: Comment | null };

export function CommentThread({
  targetKind,
  targetId,
  me,
  onAdded,
  onDeleted,
  oldestFirst = false,
  readOnly = false,
  className,
  composerTarget,
}: {
  targetKind: Comment["targetKind"];
  targetId: string;
  me: Me;
  onAdded?: () => void;
  onDeleted?: () => void;
  oldestFirst?: boolean;
  readOnly?: boolean;
  className?: string | undefined;
  composerTarget?: HTMLElement | null;
}) {
  const [text, setText] = useState("");
  const [outgoing, setOutgoing] = useState<Outgoing[]>([]);
  const comments = useInfiniteQuery({
    queryKey: ["comments", targetKind, targetId],
    queryFn: ({ pageParam }) => api.listComments(targetKind, targetId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: 1,
  });
  const newest = comments.data?.pages.flatMap((page) => page.items) ?? [];
  const loaded = oldestFirst ? newest.toReversed() : newest;
  const loadedIds = new Set(loaded.map((comment) => comment.commentId));
  const update = (localId: string, patch: Partial<Outgoing>) =>
    setOutgoing((list) => list.map((item) => (item.localId === localId ? { ...item, ...patch } : item)));

  async function send(localId: string, body: string) {
    update(localId, { failed: false });
    try {
      const saved = await api.createComment({ targetKind, targetId, text: body });
      update(localId, { saved });
      onAdded?.();
    } catch {
      update(localId, { failed: true });
    }
  }

  const client = useQueryClient();
  const [confirming, setConfirming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);

  async function remove(commentId: string) {
    setDeleting(true);
    setDeleteFailed(false);
    try {
      await api.deleteComment(commentId);
      const queryKey = ["comments", targetKind, targetId];
      await client.cancelQueries({ queryKey });
      client.setQueryData<InfiniteData<CommentPage>>(queryKey, (data) =>
        data
          ? {
              ...data,
              pages: data.pages.map((page) => ({
                ...page,
                items: page.items.filter((comment) => comment.commentId !== commentId),
              })),
            }
          : data,
      );
      setOutgoing((list) => list.filter((item) => item.saved?.commentId !== commentId));
      onDeleted?.();
    } catch {
      setDeleteFailed(true);
    } finally {
      setDeleting(false);
      setConfirming(null);
    }
  }

  const actions = (commentId: string) =>
    readOnly ? null : (
      <Menu
        align="start"
        className={styles.menu}
        trigger={
          <Button variant="icon" size="sm" shape="pill" aria-label="Thao tác với bình luận">
            <Icon icon={Ellipsis} size={16} />
          </Button>
        }
        items={[
          {
            key: "delete",
            label: "Xoá",
            icon: Trash2,
            onSelect: () => setConfirming(commentId),
          },
        ]}
      />
    );

  const end = useRef<HTMLDivElement>(null);
  const sent = outgoing.length;
  useEffect(() => {
    if (sent) end.current?.scrollIntoView({ block: "nearest" });
  }, [sent]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = text.trim();
    if (!body) return;
    const localId = crypto.randomUUID();
    setOutgoing((list) => [...list, { localId, text: body, failed: false, saved: null }]);
    setText("");
    void send(localId, body);
  }

  const more = comments.hasNextPage ? (
    <Button
      variant="ghost"
      size="sm"
      loading={comments.isFetchingNextPage}
      onClick={() => void comments.fetchNextPage()}
    >
      Xem thêm bình luận
    </Button>
  ) : null;

  const composer = readOnly ? null : (
    <form className={styles.form} onSubmit={submit}>
      <Field
        className={styles.input}
        label="Hãy bình luận gì đó"
        hideLabel
        placeholder="Hãy bình luận gì đó"
        maxLength={2000}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <Button
        type="submit"
        variant="primary"
        className={styles.send}
        aria-label="Gửi"
        disabled={!text.trim()}
      >
        <Icon icon={ArrowUp} size={16} />
      </Button>
    </form>
  );

  return (
    <section
      className={className ? `${styles.comments} ${className}` : styles.comments}
      aria-label="Bình luận"
    >
      {comments.isPending ? <Skeleton /> : null}
      {comments.isError ? (
        <>
          <FormError>Không tải được bình luận</FormError>
          <Button
            variant="ghost"
            size="sm"
            loading={comments.isFetching}
            onClick={() => void comments.refetch()}
          >
            Thử lại
          </Button>
        </>
      ) : null}
      {oldestFirst ? more : null}
      {loaded.map((comment) => {
        const reactedBy = reactionSummaryLabel(comment.reactionSummary);
        return (
          <Line
            key={comment.commentId}
            author={comment.author}
            text={comment.text}
            actions={comment.author.userId === me.userId ? actions(comment.commentId) : null}
          >
            <span>{formatRelativeDate(comment.createdAt)}</span>
            {reactedBy ? <span>Cảm xúc: {reactedBy}</span> : null}
          </Line>
        );
      })}
      {oldestFirst ? null : more}
      {outgoing
        .filter((item) => !item.saved || !loadedIds.has(item.saved.commentId))
        .map((item) => (
          <Line
            key={item.localId}
            author={me}
            text={item.text}
            pending={!item.saved}
            actions={item.saved ? actions(item.saved.commentId) : null}
          >
            {item.failed ? (
              <Button variant="ghost" size="sm" onClick={() => void send(item.localId, item.text)}>
                Chưa gửi được · Gửi lại
              </Button>
            ) : item.saved ? (
              <span>{formatRelativeDate(item.saved.createdAt)}</span>
            ) : (
              "Đang gửi"
            )}
          </Line>
        ))}
      <div ref={end} />
      {deleteFailed ? <FormError>Không xoá được bình luận</FormError> : null}
      <ConfirmDialog
        title="Xoá bình luận?"
        description="Bình luận sẽ không còn hiển thị."
        confirmLabel="Xoá"
        cancelLabel="Huỷ"
        tone="danger"
        open={confirming !== null}
        loading={deleting}
        onConfirm={() => void (confirming && remove(confirming))}
        onOpenChange={(open) => {
          if (!open && !deleting) setConfirming(null);
        }}
      />
      {composer && composerTarget !== undefined
        ? composerTarget && createPortal(composer, composerTarget)
        : composer}
    </section>
  );
}

function Line({
  author,
  text,
  pending,
  actions,
  children,
}: {
  author: Comment["author"] | Me;
  text: string;
  pending?: boolean;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className={styles.line} data-pending={pending || undefined}>
      <Avatar userId={author.userId} displayName={author.displayName} photoKey={author.photoKey} size={24} />
      <div className={styles.body}>
        <div className={styles.row}>
          <div className={styles.bubble}>
            <strong>{author.displayName}</strong>
            <span className={styles.text}>{text}</span>
          </div>
          {actions ? <span className={styles.actions}>{actions}</span> : null}
        </div>
        <span className={styles.meta}>{children}</span>
      </div>
    </div>
  );
}
