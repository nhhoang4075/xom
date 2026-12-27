"use client";

import type { UserSummary } from "@xom/protocol";
import { Button, Dialog, Icon } from "@xom/ui";
import { ChevronRight, Users } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { RetryNotice } from "#src/components/retry-notice.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { mutualFriends } from "#src/lib/mutual-friends.ts";

import styles from "./follow-list-dialog.module.css";

export interface FollowListItem {
  id: string;
  name: string;
  handle?: string | null;
  photoKey?: string | null;
}

interface FollowListDialogProps {
  type: "followers" | "following" | "friends";
  userId: string;
  onClose: () => void;
}

const LOAD_ERROR = "Không tải được danh sách";

export function FollowListDialog({ type, userId, onClose }: FollowListDialogProps) {
  const [items, setItems] = useState<FollowListItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `reloadKey` re-runs the load when the user presses retry
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    const promise =
      type === "friends"
        ? mutualFriends(
            (cursor) => api.followers(userId, cursor),
            (cursor) => api.following(userId, cursor),
            (found) => {
              if (active && found.length > 0) {
                setItems(found);
                setLoading(false);
              }
              return active;
            },
          ).then((items) => ({ items, nextCursor: null }))
        : type === "followers"
          ? api.followers(userId).then((res) => ({
              items: res.items.map((u: UserSummary) => ({
                id: u.userId,
                name: u.displayName,
                handle: u.handle,
                photoKey: u.photoKey,
              })),
              nextCursor: res.nextCursor,
            }))
          : api.following(userId).then((res) => ({
              items: res.items.map((f) => ({
                id: f.targetId,
                name: f.name,
                handle: f.handle,
                photoKey: f.photoKey,
              })),
              nextCursor: res.nextCursor,
            }));

    promise
      .then((data) => {
        if (!active) return;
        setItems(data.items);
        setCursor(data.nextCursor);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setError(LOAD_ERROR);
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [type, userId, reloadKey]);

  async function handleLoadMore() {
    if (!cursor || loadingMore || type === "friends") return;
    setLoadingMore(true);
    setError(null);
    try {
      if (type === "followers") {
        const res = await api.followers(userId, cursor);
        setItems((prev) => [
          ...prev,
          ...res.items.map((u: UserSummary) => ({
            id: u.userId,
            name: u.displayName,
            handle: u.handle,
            photoKey: u.photoKey,
          })),
        ]);
        setCursor(res.nextCursor);
      } else {
        const res = await api.following(userId, cursor);
        setItems((prev) => [
          ...prev,
          ...res.items.map((f) => ({
            id: f.targetId,
            name: f.name,
            handle: f.handle,
            photoKey: f.photoKey,
          })),
        ]);
        setCursor(res.nextCursor);
      }
    } catch {
      setError(LOAD_ERROR);
    } finally {
      setLoadingMore(false);
    }
  }

  const title = type === "friends" ? "Bạn bè" : type === "followers" ? "Người theo dõi" : "Đang theo dõi";

  return (
    <Dialog
      open
      title={title}
      contentClassName={styles.content}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {loading ? (
        <div className={styles.state} role="status">
          Đang tải…
        </div>
      ) : error && items.length === 0 ? (
        <div className={styles.state}>
          <RetryNotice message={error} onRetry={() => setReloadKey((key) => key + 1)} />
        </div>
      ) : items.length === 0 ? (
        <div className={styles.state}>
          <span className={styles.illustration}>
            <Icon icon={Users} size={24} />
          </span>
          <strong>
            {type === "friends"
              ? "Chưa có bạn bè"
              : type === "followers"
                ? "Chưa có ai theo dõi"
                : "Chưa theo dõi ai"}
          </strong>
          {type === "friends" ? <span>Hai người sẽ trở thành bạn bè khi theo dõi nhau.</span> : null}
        </div>
      ) : (
        <>
          <ul className={styles.list}>
            {items.map((item) => {
              const identity = (
                <>
                  <Avatar userId={item.id} displayName={item.name} photoKey={item.photoKey} />
                  <span className={styles.identity}>
                    <strong>{item.name}</strong>
                    {item.handle ? <span>@{item.handle}</span> : null}
                  </span>
                </>
              );
              return (
                <li key={item.id}>
                  {item.handle ? (
                    <Link
                      href={`/u/${item.handle}`}
                      className={styles.row}
                      onClick={onClose}
                      aria-label={`Hồ sơ ${item.name} @${item.handle}`}
                    >
                      {identity}
                      <Icon icon={ChevronRight} size={16} />
                    </Link>
                  ) : (
                    <div className={styles.row}>{identity}</div>
                  )}
                </li>
              );
            })}
          </ul>
          {error ? (
            <RetryNotice
              message={error}
              onRetry={() => (cursor ? void handleLoadMore() : setReloadKey((key) => key + 1))}
              loading={loadingMore}
            />
          ) : null}
          {cursor && !error ? (
            <Button
              variant="ghost"
              className={styles.more}
              onClick={() => void handleLoadMore()}
              loading={loadingMore}
            >
              Xem thêm
            </Button>
          ) : null}
        </>
      )}
    </Dialog>
  );
}
