"use client";

import { useMemo, useState } from "react";
import { photoUrl } from "#src/lib/photo.ts";

const BG_PALETTE = [
  "#E0F2FE", // sky-100
  "#FCE7F3", // pink-100
  "#FEF3C7", // amber-100
  "#DCFCE7", // emerald-100
  "#F3E8FF", // purple-100
  "#FFEDD5", // orange-100
  "#E0E7FF", // indigo-100
  "#F1F5F9", // slate-100
];

const TEXT_PALETTE = [
  "#0369A1", // sky-700
  "#BE185D", // pink-700
  "#B45309", // amber-700
  "#15803D", // emerald-700
  "#7E22CE", // purple-700
  "#C2410C", // orange-700
  "#4338CA", // indigo-700
  "#334155", // slate-700
];

/** Sinh chỉ số màu cố định [0..7] từ chuỗi id/tên. */
function pickColorIndex(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash << 5) - hash + id.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash) % 8;
}

export interface AvatarProps {
  photoKey?: string | null;
  displayName: string;
  userId?: string;
  size?: 20 | 24 | 32 | 40 | 64 | 96 | number;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Component hiển thị ảnh đại diện (spec/10-ui.md §3).
 * Tròn, kích thước 20/24/32/40/64/96 px.
 * Không có ảnh hoặc nạp lỗi: chữ cái đầu trên nền 1 trong 8 màu nhạt cố định sinh từ userId.
 */
export function Avatar({
  photoKey,
  displayName,
  userId = "",
  size = 40,
  className = "",
  style = {},
}: AvatarProps) {
  const [imgError, setImgError] = useState(false);
  const src = useMemo(() => (imgError ? null : photoUrl(photoKey)), [photoKey, imgError]);

  const initial = useMemo(() => {
    const trimmed = displayName.trim();
    return trimmed ? trimmed.charAt(0).toUpperCase() : "?";
  }, [displayName]);

  const colorIdx = useMemo(() => pickColorIndex(userId || displayName), [userId, displayName]);
  const bg = BG_PALETTE[colorIdx] ?? "#E0F2FE";
  const fg = TEXT_PALETTE[colorIdx] ?? "#0369A1";

  const containerStyle: React.CSSProperties = {
    width: size,
    height: size,
    borderRadius: "50%",
    overflow: "hidden",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    userSelect: "none",
    ...style,
  };

  if (src) {
    return (
      <span className={className} style={containerStyle}>
        {/* biome-ignore lint/performance/noImgElement: user avatar loaded from object store */}
        <img
          src={src}
          alt={displayName}
          onError={() => setImgError(true)}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            display: "block",
          }}
        />
      </span>
    );
  }

  const fontSize = Math.max(10, Math.floor(size * 0.45));

  return (
    <span
      role="img"
      className={className}
      style={{
        ...containerStyle,
        backgroundColor: bg,
        color: fg,
        fontWeight: 600,
        fontSize,
      }}
      aria-label={displayName}
    >
      {initial}
    </span>
  );
}
