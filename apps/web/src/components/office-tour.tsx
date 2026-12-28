"use client";

import { NPC_PROFILES } from "@xom/protocol";
import { Button } from "@xom/ui";
import type { AvatarSnapshot, WorldView } from "@xom/world-view";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "#src/hooks/use-reduced-motion.ts";
import { ASSETS_URL } from "#src/lib/world/assets-url.ts";
import { emoteImageUrl } from "#src/lib/world/emote-art.ts";
import { readWorldColors } from "#src/lib/world/world-colors.ts";
import styles from "./office-tour.module.css";

const stops = {
  may: {
    x: 292,
    y: 931,
    label: "Góc cà phê",
    text: "Gặp Mây để chơi bóng bàn, đố vui hoặc chọn nhạc cho cả xóm.",
  },
  an: { x: 1008, y: 86, label: "Lễ tân", text: "An đứng sau quầy để giúp bạn xem lịch và sắp xếp sự kiện." },
  muc: { x: 672, y: 896, label: "Thư viện", text: "Ghé thư viện gặp Mực khi bạn cần tìm tài liệu của nhóm." },
};

export type TourStop = keyof typeof stops;
export function OfficeTour({
  compact = false,
  place,
  setPlace,
}: {
  compact?: boolean;
  place: TourStop;
  setPlace: (value: TourStop) => void;
}) {
  const container = useRef<HTMLDivElement>(null);

  const current = useRef(place);
  const still = useReducedMotion();
  const [status, setStatus] = useState("Đang tải bản đồ…");
  useEffect(() => {
    current.current = place;
  }, [place]);
  useEffect(() => {
    const parent = container.current;
    if (!parent) return;
    let disposed = false;
    let view: WorldView | undefined;
    import("@xom/world-view")
      .then(({ createWorldView, renderMapFor }) => {
        if (disposed) return;
        const map = renderMapFor("team_office");
        const start = performance.now();
        view = createWorldView({
          parent,
          map,
          colors: readWorldColors(),
          assetsUrl: ASSETS_URL,
          emoteImageUrl,
          source: {
            areaUnlockedAt: () => null,
            display: () => ({ showChatBubbles: true }),
            doorOpen: () => false,
            spaceItems: () => [],
            path: () => [],
            zones: () => map.zones.map((z) => ({ ...z, locked: false, eventTitle: null, eventTime: null })),
            avatars: (now) => {
              const phase = still ? 1 : ((now - start) / 1000) % 10;
              const walking = phase < 1 || (phase >= 6 && phase < 7);
              const offset = Math.min(1, Math.max(0, 1 - phase, phase - 6));
              const [first, ...others] = NPC_PROFILES.map(
                ({ key, look, displayName }, index): AvatarSnapshot => {
                  const point = stops[key];
                  return {
                    userId: key,
                    shortId: index + 1,
                    displayName,
                    look,
                    isSelf: current.current === key && key !== "may",
                    x: point.x + (key === "may" ? offset * 57 : 0),
                    y: point.y,
                    elevation: 0,
                    walking: key === "may" && walking,
                    dir: key === "may" ? (phase >= 6 ? "right" : "left") : "down",
                    presence: "online",
                    activity: null,
                    zoneId: null,
                    recording: false,
                    bubble:
                      key === "may" && phase >= 1 && phase < 6
                        ? { text: "Chơi bóng bàn nhé?", at: now - (phase - 1) * 1000 }
                        : null,
                    emote: null,
                  };
                },
              );
              if (!first) return others;
              const guest: AvatarSnapshot = {
                ...first,
                userId: "visitor",
                shortId: 4,
                displayName: "Bạn",
                look: {
                  body: { itemKey: "body_03" },
                  hair: { itemKey: "hair_03", variant: "04" },
                  outfit: { itemKey: "outfit_05", variant: "01" },
                },
                x: 236,
                y: 934,
                dir: "right",
                isSelf: current.current === "may",
                walking: false,
                bubble: null,
              };
              return [first, ...others, guest];
            },
          },
        });
        setStatus("");
      })
      .catch(() => {
        if (!disposed) setStatus("Chưa tải được bản đồ. Bạn thử mở lại nhé.");
      });
    return () => {
      disposed = true;
      view?.destroy();
    };
  }, [still]);
  return (
    <div className={compact ? styles.compact : undefined}>
      <div className={styles.stops}>
        {NPC_PROFILES.map(({ key }) => (
          <Button
            size="sm"
            shape="pill"
            key={key}
            variant={key === place ? "accent" : "secondary"}
            aria-pressed={place === key}
            onClick={() => setPlace(key)}
          >
            {stops[key].label}
          </Button>
        ))}
      </div>
      <div className={styles.map} data-room={place} role="img" aria-label={stops[place].label}>
        <div className={styles.viewport} ref={container} />
        {status && <span className={styles.status}>{status}</span>}
      </div>
      <p className={compact ? styles.hidden : undefined} aria-live="polite">
        {stops[place].text}
      </p>
    </div>
  );
}
