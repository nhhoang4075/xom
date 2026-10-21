"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import { useAuth } from "#src/providers/auth.tsx";
import { useToast } from "#src/providers/toast.tsx";

interface FollowButtonProps {
  targetUserId: string;
  initialFollowedByMe: boolean;
  isMe: boolean;
  onCountChange?: (delta: number) => void;
}

/**
 * Nút theo dõi / đang theo dõi trên trang hồ sơ người dùng (spec/10-ui.md §6.3).
 * Ẩn trên hồ sơ chính mình. Khách chưa đăng nhập bấm nút sẽ chuyển tới /login?next=...
 */
export function FollowButton({ targetUserId, initialFollowedByMe, isMe, onCountChange }: FollowButtonProps) {
  const router = useRouter();
  const { me } = useAuth();
  const { toast } = useToast();

  const [followed, setFollowed] = useState(initialFollowedByMe);
  const [loading, setLoading] = useState(false);

  if (isMe) return null;

  async function handleToggle() {
    if (loading) return;
    if (me === undefined) return; // Đang tải thông tin phiên, không làm gì
    if (me === null) {
      router.push(`/login?next=${encodeURIComponent(window.location.pathname)}`);
      return;
    }

    const nextState = !followed;
    const delta = nextState ? 1 : -1;

    // Cập nhật lạc quan
    setFollowed(nextState);
    onCountChange?.(delta);
    setLoading(true);

    try {
      if (nextState) {
        await api.follow("user", targetUserId);
      } else {
        await api.unfollow("user", targetUserId);
      }
    } catch {
      // Trả đúng phần đó về như cũ và hiện toast lỗi không tự ẩn (spec/10-ui.md §6.3 luật 4)
      setFollowed(!nextState);
      onCountChange?.(-delta);
      toast({
        kind: "error",
        message: "Chưa lưu được. Đã trả lại như cũ.",
        action: {
          label: "Thử lại",
          onClick: () => {
            void handleToggle();
          },
        },
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <button
      type="button"
      className={`btn ${followed ? "" : "btn-primary"}`}
      onClick={() => void handleToggle()}
      disabled={loading || me === undefined}
    >
      {followed ? "Đang theo dõi" : "Theo dõi"}
    </button>
  );
}
