"use client";

import type { MediaVideoTarget } from "@xom/core/ports/media-client";
import type { Me } from "@xom/protocol";
import { Button, Icon, type ProfilePhotoSize, SegmentedControl } from "@xom/ui";
import { ChevronLeft, ChevronRight, Focus, LayoutGrid } from "lucide-react";
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import { usePhone } from "#src/hooks/use-media-query.ts";
import type { MediaParticipantView } from "#src/lib/media/types.ts";
import {
  GRID_PAGE_SIZE,
  gridColumns,
  gridRows,
  pageCount,
  pageOf,
  pinSpeaker,
  SPOTLIGHT_HINT_FROM,
  SPOTLIGHT_SIDE_TILES,
  shareToShow,
  spotlightOf,
} from "#src/lib/media/video-grid.ts";
import { useMedia } from "#src/providers/use-media.ts";
import { OverlayCard } from "./overlay-card.tsx";
import { ScreenShareTile } from "./screen-share-tile.tsx";
import { useSelfCamera } from "./use-self-camera.ts";
import styles from "./video-grid-overlay.module.css";
import { VideoTile } from "./video-tile.tsx";

type Mode = "grid" | "spotlight";

type ScreenShareView = Pick<
  MediaParticipantView,
  "userId" | "displayName" | "screenShareActive" | "attachScreenShare"
> & { own?: boolean };

interface GridPerson {
  key: string;
  userId: string;
  name: string;
  photoKey: string | null;
  speaking: boolean;
  micOn: boolean;
  self: boolean;
  participant?: MediaParticipantView;
  share?: ScreenShareView;
  stream: MediaStream | null;
}

const SWIPE_PX = 48;
const SPOTLIGHT_PHOTO = 96;
const SIDE_PHOTO = 40;

function gridPhoto(columns: number, phone: boolean): ProfilePhotoSize {
  return phone || columns < 3 ? 96 : 64;
}

function Cell({
  person,
  photoSize,
  onPick,
  pickLabel,
}: {
  person: GridPerson;
  photoSize: ProfilePhotoSize;
  onPick: () => void;
  pickLabel: string;
}) {
  const content = person.share ? (
    <ScreenShareTile participant={person.share} size="stage" own={person.share.own === true} />
  ) : (
    <VideoTile
      userId={person.userId}
      name={person.name}
      photoKey={person.photoKey}
      speaking={person.speaking}
      micOn={person.micOn}
      self={person.self}
      {...(person.participant ? { participant: person.participant } : {})}
      stream={person.stream}
      photoSize={photoSize}
    />
  );
  return (
    // biome-ignore lint/a11y/useSemanticElements: a figure cannot sit inside a button
    <div
      className={`${styles.cell} ${styles.pick}`}
      role="button"
      tabIndex={0}
      aria-label={`${pickLabel}: ${person.self ? "Bạn" : person.name}`}
      onClick={onPick}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onPick();
      }}
    >
      {content}
    </div>
  );
}

export function VideoGridOverlay({
  me,
  roomName,
  shareUserId = null,
  onClose,
}: {
  me: Me;
  roomName: string | null;
  shareUserId?: string | null;
  onClose: () => void;
}) {
  const media = useMedia();
  const phone = usePhone();
  const selfStream = useSelfCamera();
  const { attachScreenShare, localScreenShare, localScreenSurface } = media;
  const shares = useMemo<ScreenShareView[]>(
    () => [
      ...(localScreenShare
        ? [
            {
              userId: me.userId,
              displayName: me.displayName,
              screenShareActive: true,
              own: localScreenSurface !== "browser",
              attachScreenShare: (target: MediaVideoTarget) => attachScreenShare(me.userId, target),
            },
          ]
        : []),
      ...media.participants.filter((person) => person.screenShareActive),
    ],
    [me.userId, me.displayName, localScreenShare, localScreenSurface, attachScreenShare, media.participants],
  );
  const [focusShareId, setFocusShareId] = useState<string | null>(shareUserId);
  const activeShare = shareToShow(shares, focusShareId);
  const [mode, setMode] = useState<Mode>(activeShare ? "spotlight" : "grid");
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const swipeFrom = useRef<number | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const people = useMemo<GridPerson[]>(
    () => [
      {
        key: me.userId,
        userId: me.userId,
        name: me.displayName,
        photoKey: me.photoKey,
        speaking: media.localSpeaking,
        micOn: media.localMic,
        self: true,
        stream: selfStream,
      },
      ...media.participants.map((person) => ({
        key: person.userId,
        userId: person.userId,
        name: person.displayName,
        photoKey: null,
        speaking: person.speaking,
        micOn: person.micOn,
        self: false,
        participant: person,
        stream: null,
      })),
    ],
    [me, media.localMic, media.localSpeaking, media.participants, selfStream],
  );

  const spotlight = mode === "spotlight" && !phone;
  const pageSize = phone ? 1 : GRID_PAGE_SIZE;
  const gridItems = useMemo<GridPerson[]>(
    () => [
      ...shares.map((share) => ({
        key: `screen-${share.userId}`,
        userId: share.userId,
        name: `Màn hình của ${share.displayName}`,
        photoKey: null,
        speaking: false,
        micOn: true,
        self: false,
        share,
        stream: null,
      })),
      ...people,
    ],
    [shares, people],
  );
  const ordered = useMemo(() => pinSpeaker(gridItems, (p) => p.speaking, pageSize), [gridItems, pageSize]);
  const pages = pageCount(ordered.length, pageSize);
  const current = Math.min(page, pages - 1);
  const shown = pageOf(ordered, current, pageSize);
  const sized = Math.min(ordered.length, pageSize);
  const columns = gridColumns(sized);
  const rows = gridRows(sized, columns);
  const focus = spotlight
    ? spotlightOf(
        people,
        (p) => p.speaking,
        (p) => p.self,
        (p) => p.userId === pinnedId,
      )
    : null;
  const stageShare = activeShare && pinnedId === null ? activeShare : null;
  const rail = !focus
    ? []
    : stageShare
      ? gridItems.filter((item) => item.share?.userId !== stageShare.userId)
      : [...gridItems.filter((item) => item.share), ...focus.others];
  const side = rail.slice(0, SPOTLIGHT_SIDE_TILES);
  const hiddenSide = rail.length - side.length;
  const count = people.length;
  const { setVisibleVideoUsers } = media;
  const visibleIds = (focus ? [focus.main, ...side] : shown)
    .filter((person) => !person.self && !person.share)
    .map((person) => person.userId)
    .join(",");

  useEffect(() => {
    setVisibleVideoUsers(visibleIds === "" ? [] : visibleIds.split(","));
    return () => setVisibleVideoUsers(null);
  }, [visibleIds, setVisibleVideoUsers]);

  return (
    <OverlayCard
      label="Họp video"
      title={roomName ? `Họp video · ${roomName}` : "Họp video"}
      onClose={onClose}
      onTouchStart={(event) => {
        swipeFrom.current = event.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(event) => {
        const from = swipeFrom.current;
        const to = event.changedTouches[0]?.clientX;
        swipeFrom.current = null;
        if (!phone || from === null || to === undefined || Math.abs(to - from) < SWIPE_PX) return;
        setPage(Math.min(Math.max(current + (to < from ? 1 : -1), 0), pages - 1));
      }}
      actions={
        <>
          <span className={styles.count}>{count} người</span>
          {!spotlight && count >= SPOTLIGHT_HINT_FROM && !phone ? (
            <span className={styles.hint}>Đông người, thử Tâm điểm</span>
          ) : null}
          {pages > 1 && !spotlight ? (
            <span className={styles.pager}>
              <Button
                variant="icon"
                size="sm"
                aria-label="Trang trước"
                disabled={current === 0}
                onClick={() => setPage(current - 1)}
              >
                <Icon icon={ChevronLeft} size={16} />
              </Button>
              <span className={styles.page}>
                {current + 1}/{pages}
              </span>
              <Button
                variant="icon"
                size="sm"
                aria-label="Trang sau"
                disabled={current >= pages - 1}
                onClick={() => setPage(current + 1)}
              >
                <Icon icon={ChevronRight} size={16} />
              </Button>
            </span>
          ) : null}
          {phone ? null : (
            <SegmentedControl<Mode>
              label="Kiểu hiển thị"
              value={mode}
              onValueChange={setMode}
              options={[
                { value: "grid", label: "Lưới", icon: LayoutGrid },
                { value: "spotlight", label: "Tâm điểm", icon: Focus },
              ]}
            />
          )}
        </>
      }
    >
      {focus ? (
        <div className={styles.spotlight}>
          <div className={styles.main}>
            {stageShare ? (
              <ScreenShareTile
                key={stageShare.userId}
                participant={stageShare}
                size="stage"
                own={stageShare.own === true}
              />
            ) : (
              <Cell
                person={focus.main}
                photoSize={SPOTLIGHT_PHOTO}
                pickLabel="Bỏ ghim"
                onPick={() => setPinnedId(null)}
              />
            )}
          </div>
          <div className={styles.side}>
            {side.map((person) => (
              <div key={person.key} className={styles.sideTile}>
                <Cell
                  person={person}
                  photoSize={SIDE_PHOTO}
                  pickLabel="Chọn làm khung chính"
                  onPick={() => {
                    if (person.share) {
                      setFocusShareId(person.share.userId);
                      setPinnedId(null);
                    } else {
                      setPinnedId(person.userId);
                    }
                  }}
                />
              </div>
            ))}
            {hiddenSide > 0 ? <div className={styles.more}>+{hiddenSide}</div> : null}
          </div>
        </div>
      ) : (
        <div className={styles.stage}>
          <div className={styles.grid} style={{ "--cols": columns, "--rows": rows } as CSSProperties}>
            {shown.map((person) => (
              <Cell
                key={person.key}
                person={person}
                photoSize={gridPhoto(columns, phone)}
                pickLabel="Phóng to"
                onPick={() => {
                  if (person.share) {
                    setFocusShareId(person.share.userId);
                    setPinnedId(null);
                  } else {
                    setPinnedId(person.userId);
                  }
                  setMode("spotlight");
                }}
              />
            ))}
          </div>
        </div>
      )}
    </OverlayCard>
  );
}
