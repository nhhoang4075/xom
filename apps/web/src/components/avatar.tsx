"use client";

import { useMemo, useState } from "react";
import { photoUrl } from "#src/lib/photo.ts";

const BG_PALETTE = ["#E0F2FE", "#FCE7F3", "#FEF3C7", "#DCFCE7", "#F3E8FF", "#FFEDD5", "#E0E7FF", "#F1F5F9"];

const TEXT_PALETTE = ["#0369A1", "#BE185D", "#B45309", "#15803D", "#7E22CE", "#C2410C", "#4338CA", "#334155"];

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
