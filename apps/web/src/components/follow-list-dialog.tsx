"use client";

import type { UserSummary } from "@xom/protocol";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { RetryNotice } from "#src/components/retry-notice.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { mutualFriends } from "#src/lib/mutual-friends.ts";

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

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function FollowListDialog({ type, userId, onClose }: FollowListDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [items, setItems] = useState<FollowListItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const activeDialog = dialog as HTMLDivElement;

    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusableElements = () =>
      Array.from(activeDialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
    const focusables = focusableElements();
    (focusables[0] ?? activeDialog).focus();

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== "Tab") return;

      const currentFocusables = focusableElements();
      const first = currentFocusables[0];
      const last = currentFocusables.at(-1);
      if (!first || !last) {
        e.preventDefault();
        activeDialog.focus();
      } else if (
        e.shiftKey &&
        (document.activeElement === first || !activeDialog.contains(document.activeElement))
      ) {
        e.preventDefault();
        last.focus();
      } else if (
        !e.shiftKey &&
        (document.activeElement === last || !activeDialog.contains(document.activeElement))
      ) {
        e.preventDefault();
        first.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
  }, [onClose]);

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
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0, 0, 0, 0.5)",
        display: "grid",
        placeItems: "center",
        zIndex: "var(--xom-z-dialog, 500)",
        padding: "var(--xom-space-4)",
      }}
    >
      <div
        ref={dialogRef}
        className="card stack"
        style={{
          maxWidth: 480,
          width: "100%",
          maxHeight: "80vh",
          overflowY: "auto",
          padding: "var(--xom-space-5)",
          gap: "var(--xom-space-4)",
        }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="follow-dialog-title"
        tabIndex={-1}
      >
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <h2 id="follow-dialog-title" style={{ margin: 0, fontSize: "var(--xom-text-lg)" }}>
            {title}
          </h2>
          <button
            type="button"
            className="btn"
            style={{ padding: "4px 8px", borderColor: "transparent", background: "transparent" }}
            onClick={onClose}
            aria-label="Đóng"
          >
            ✕
          </button>
        </div>

        {loading ? (
          <p className="muted">Đang tải…</p>
        ) : error && items.length === 0 ? (
          <RetryNotice message={error} onRetry={() => setReloadKey((key) => key + 1)} />
        ) : items.length === 0 ? (
          <p className="muted">
            {type === "friends"
              ? "Chưa có bạn bè."
              : type === "followers"
                ? "Chưa có ai theo dõi."
                : "Chưa theo dõi ai."}
          </p>
        ) : (
          <ul className="list" style={{ gap: "var(--xom-space-2)" }}>
            {items.map((item) => {
              const initial = item.name.trim().charAt(0).toUpperCase() || "?";
              return (
                <li
                  key={item.id}
                  className="row"
                  style={{
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "var(--xom-space-2) 0",
                  }}
                >
                  <div className="row" style={{ gap: "var(--xom-space-3)", alignItems: "center" }}>
                    <div
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: "var(--xom-radius-full, 9999px)",
                        background: "var(--xom-color-accent)",
                        color: "var(--xom-color-on-accent)",
                        display: "grid",
                        placeItems: "center",
                        fontSize: "var(--xom-text-sm)",
                        fontWeight: "bold",
                        flexShrink: 0,
                      }}
                    >
                      {initial}
                    </div>
                    <div>
                      <strong>{item.name}</strong>
                      {item.handle ? (
                        <div className="muted" style={{ fontSize: "var(--xom-text-xs)" }}>
                          @{item.handle}
                        </div>
                      ) : null}
                    </div>
                  </div>

                  {item.handle ? (
                    <Link
                      href={`/u/${item.handle}`}
                      className="btn"
                      style={{ fontSize: "var(--xom-text-xs)", padding: "4px 8px" }}
                      onClick={onClose}
                    >
                      Hồ sơ
                    </Link>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}

        {error && items.length > 0 ? <p className="error">{error}</p> : null}

        {cursor && !loading && (
          <button
            type="button"
            className="btn"
            style={{ width: "100%", marginTop: "var(--xom-space-2)" }}
            onClick={() => void handleLoadMore()}
            disabled={loadingMore}
          >
            {loadingMore ? "Đang tải…" : "Xem thêm"}
          </button>
        )}
      </div>
    </div>
  );
}
