"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Me, Post } from "@xom/protocol";
import { Button, Card, ConfirmDialog, Icon, Menu, Popover, TextareaField } from "@xom/ui";
import { Ellipsis, MessageCircle, Pencil, SmilePlus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { CommentThread } from "#src/components/comment-thread.tsx";
import { PhotoGrid } from "#src/components/photo-grid.tsx";
import { PostPhoto } from "#src/components/post-photo.tsx";
import { useOptimisticAction } from "#src/hooks/use-optimistic-action.ts";
import { api } from "#src/lib/api/endpoints.ts";
import {
  type FeedData,
  mapPost,
  REACTION_CHOICES,
  reactionSummaryLabel,
  removePost,
  withReaction,
} from "#src/lib/feed.ts";
import { formatRelativeDate } from "#src/lib/relative-date.ts";
import { useToast } from "#src/providers/toast.tsx";
import styles from "./post-card.module.css";
import { ReactionIcon } from "./reaction-icon.tsx";

type Reaction = { emoji: string; mine: boolean };

export function PostCard({
  post,
  me,
  feedKey,
  spaceName,
}: {
  post: Post;
  me: Me;
  feedKey: string[];
  spaceName?: string;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [showComments, setShowComments] = useState(false);
  const [picking, setPicking] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const change = (next: (post: Post) => Post) =>
    queryClient.setQueryData<FeedData>(feedKey, (data) => data && mapPost(data, post.postId, next));
  const setMine = (emoji: string, mine: boolean) =>
    change((current) => ({ ...current, reactions: withReaction(current.reactions, emoji, mine) }));
  const react = useOptimisticAction<Reaction, true>({
    queryKey: feedKey,
    save: ({ emoji, mine }) => {
      const body = { targetKind: "post" as const, targetId: post.postId, emoji };
      return mine ? api.addReaction(body) : api.removeReaction(body);
    },
    optimistic: ({ emoji, mine }) => {
      setMine(emoji, mine);
      return true;
    },
    rollback: ({ emoji, mine }) => setMine(emoji, !mine),
    onSettled: async () => {
      try {
        const { reactionSummary } = await api.getPost(post.postId);
        change((current) => ({ ...current, reactionSummary }));
      } catch {
        return;
      }
    },
  });
  const edit = useMutation({
    mutationFn: (text: string) => api.updatePost(post.postId, { text }),
    onSuccess: (updated) => {
      change(() => updated);
      setDraft(null);
    },
    onError: () => toast.error("Không sửa được bài"),
  });
  const remove = useMutation({
    mutationFn: () => api.deletePost(post.postId),
    onSuccess: () => {
      queryClient.setQueryData<FeedData>(feedKey, (data) => data && removePost(data, post.postId));
    },
    onError: () => toast.error("Không xoá được bài"),
  });
  const toggle = (emoji: string) =>
    react.run({ emoji, mine: !post.reactions.find((entry) => entry.emoji === emoji)?.mine });

  const reactedBy = reactionSummaryLabel(post.reactionSummary);

  return (
    <Card padding="md">
      <article className={styles.post} aria-label={`Bài của ${post.author.displayName}`}>
        <header className={styles.head}>
          <Avatar
            userId={post.author.userId}
            displayName={post.author.displayName}
            photoKey={post.author.photoKey}
            size={40}
          />
          <div className={styles.who}>
            <Link href={`/u/${post.author.handle}`} className={styles.name}>
              {post.author.displayName}
            </Link>
            <span className={styles.meta}>
              {spaceName ? <span>{spaceName}</span> : null}
              <time dateTime={post.createdAt}>{formatRelativeDate(post.createdAt)}</time>
            </span>
          </div>
          {post.author.userId === me.userId ? (
            <Menu
              align="end"
              trigger={
                <Button variant="icon" aria-label="Thao tác với bài đăng">
                  <Icon icon={Ellipsis} size={16} />
                </Button>
              }
              items={[
                { key: "edit", label: "Sửa", icon: Pencil, onSelect: () => setDraft(post.text) },
                {
                  key: "delete",
                  label: "Xoá",
                  icon: Trash2,
                  danger: true,
                  onSelect: () => setDeleting(true),
                },
              ]}
            />
          ) : null}
        </header>
        {draft === null ? (
          <p className={styles.text}>{post.text}</p>
        ) : (
          <form
            className={styles.edit}
            onSubmit={(event) => {
              event.preventDefault();
              if (draft.trim()) edit.mutate(draft.trim());
            }}
          >
            <TextareaField
              label="Sửa bài đăng"
              hideLabel
              maxLength={5000}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
            <div className={styles.editActions}>
              <Button variant="ghost" onClick={() => setDraft(null)}>
                Huỷ
              </Button>
              <Button type="submit" variant="primary" loading={edit.isPending} disabled={!draft.trim()}>
                {edit.isPending ? "Đang lưu…" : "Lưu"}
              </Button>
            </div>
          </form>
        )}
        {post.photoKeys.length > 0 ? (
          <PhotoGrid count={post.photoKeys.length}>
            {post.photoKeys.map((photoKey, index) => (
              <div key={photoKey}>
                <PostPhoto photoKey={photoKey} alt={`Ảnh bài đăng ${index + 1}`} />
              </div>
            ))}
          </PhotoGrid>
        ) : null}
        {reactedBy ? <span className={styles.meta}>{reactedBy}</span> : null}
        <div className={styles.actions}>
          {post.reactions.map((entry) => (
            <Button
              key={entry.emoji}
              size="sm"
              shape="pill"
              variant={entry.mine ? "accent" : "secondary"}
              aria-pressed={entry.mine}
              aria-label={`${entry.emoji} ${entry.count}`}
              onClick={() => toggle(entry.emoji)}
            >
              <ReactionIcon emoji={entry.emoji} />
              {entry.count}
            </Button>
          ))}
          <Popover
            open={picking}
            onOpenChange={setPicking}
            label="Chọn cảm xúc"
            className={styles.pickerPopover}
            align="start"
            trigger={
              <Button variant="icon" size="sm" aria-label="Thả cảm xúc">
                <Icon icon={SmilePlus} size={16} />
              </Button>
            }
          >
            <div className={styles.picker}>
              {REACTION_CHOICES.map(({ emoji }) => (
                <Button
                  key={emoji}
                  variant="ghost"
                  size="sm"
                  aria-label={`Thả ${emoji}`}
                  onClick={() => {
                    toggle(emoji);
                    setPicking(false);
                  }}
                >
                  <ReactionIcon emoji={emoji} />
                </Button>
              ))}
            </div>
          </Popover>
          <Button
            variant="ghost"
            size="sm"
            className={styles.comments}
            aria-expanded={showComments}
            aria-label={`Bình luận (${post.commentCount})`}
            onClick={() => setShowComments((shown) => !shown)}
          >
            <Icon icon={MessageCircle} size={16} />
            {post.commentCount}
          </Button>
        </div>
        {showComments ? (
          <CommentThread
            targetKind="post"
            className={styles.thread}
            targetId={post.postId}
            me={me}
            onAdded={() => change((current) => ({ ...current, commentCount: current.commentCount + 1 }))}
            onDeleted={() => change((current) => ({ ...current, commentCount: current.commentCount - 1 }))}
          />
        ) : null}
      </article>
      <ConfirmDialog
        title="Xoá bài đăng?"
        description="Bài và bình luận sẽ không còn hiển thị."
        confirmLabel="Xoá"
        cancelLabel="Huỷ"
        tone="danger"
        open={deleting}
        loading={remove.isPending}
        onOpenChange={setDeleting}
        onConfirm={() => remove.mutate()}
      />
    </Card>
  );
}
