"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useOptimisticPatch } from "#src/hooks/use-optimistic-patch.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { useAuth } from "#src/providers/auth.tsx";

interface FollowButtonProps {
  targetUserId: string;
  initialFollowedByMe: boolean;
  isMe: boolean;
  onFollowChange?: (followed: boolean) => void;
}

/**
 * Nút theo dõi / đang theo dõi trên trang hồ sơ người dùng (spec/10-ui.md §6.3).
 * Dùng useOptimisticPatch (TanStack Query), không toast thành công khi theo dõi.
 * Ẩn trên hồ sơ chính mình. Khách chưa đăng nhập bấm nút sẽ chuyển tới /login?next=...
 */
export function FollowButton({ targetUserId, initialFollowedByMe, isMe, onFollowChange }: FollowButtonProps) {
  const router = useRouter();
  const { me } = useAuth();

  const { value, update } = useOptimisticPatch<boolean, boolean>({
    queryKey: ["follows", "user", targetUserId],
    load: async () => initialFollowedByMe,
    apply: (_base, patch) => patch,
    save: async (patch) => {
      if (patch) {
        await api.follow("user", targetUserId);
      } else {
        await api.unfollow("user", targetUserId);
      }
      return patch;
    },
  });

  const followed = value ?? initialFollowedByMe;

  useEffect(() => {
    onFollowChange?.(followed);
  }, [followed, onFollowChange]);

  if (isMe) return null;

  function handleToggle() {
    if (me === undefined) return; // Đang tải thông tin phiên, không làm gì
    if (me === null) {
      router.push(`/login?next=${encodeURIComponent(window.location.pathname)}`);
      return;
    }

    update(!followed);
  }

  return (
    <button
      type="button"
      className={`btn ${followed ? "" : "btn-primary"}`}
      onClick={handleToggle}
      disabled={me === undefined}
    >
      {followed ? "Đang theo dõi" : "Theo dõi"}
    </button>
  );
}
