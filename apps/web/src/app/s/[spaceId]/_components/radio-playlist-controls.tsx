"use client";

import { COFFEE_STATION } from "@xom/core/sim";
import type { RadioControl, RadioDiscTrack, RadioPlaylist, RadioRepeatMode, RadioTrack } from "@xom/protocol";
import { Button, Icon, Menu, type MenuItem } from "@xom/ui";
import {
  ArrowDown,
  ArrowUp,
  AudioLines,
  ChevronRight,
  Coffee,
  Disc3,
  Ellipsis,
  GripVertical,
  LockKeyhole,
  Music2,
  Play,
  Repeat,
  Repeat1,
  SkipForward,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  type CSSProperties,
  type DragEvent,
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { useDelayedLoading } from "#src/hooks/use-delayed-loading.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { stationTracks } from "#src/lib/world/radio-stations.ts";
import styles from "./radio-playlist-controls.module.css";
import {
  RadioAddTrackDialog,
  RadioDeleteTrackDialog,
  RadioDiscDialog,
  radioPlaylistError,
} from "./radio-playlist-dialogs.tsx";

function getBundledTrack() {
  const first = stationTracks(COFFEE_STATION)[0];
  if (!first) throw new Error("Missing bundled radio track");
  return first;
}

const bundledTrack = getBundledTrack();

function formatTime(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

function rangePosition(event: PointerEvent<HTMLDivElement>, durationMs: number) {
  const bounds = event.currentTarget.getBoundingClientRect();
  if (bounds.width <= 0) return 0;
  const ratio = clamp((event.clientX - bounds.left) / bounds.width, 0, 1);
  return Math.round(ratio * durationMs);
}

function repeatLabel(mode: RadioRepeatMode) {
  if (mode === "one") return "Lặp một bài";
  if (mode === "off") return "Tắt lặp";
  return "Lặp danh sách";
}

function repeatIcon(mode: RadioRepeatMode) {
  if (mode === "one") return Repeat1;
  return Repeat;
}

export function RadioPlaylistControls({
  spaceId,
  playlist,
  worldRevision,
  currentTrackId,
  canManage,
  playing,
  elapsedMs,
  playlistReady,
  repeatMode,
  volume,
  pending,
  onClose,
  onChange,
  onVolume,
  onToggle,
  onControl,
  playlistError,
}: {
  spaceId: string;
  playlist: RadioPlaylist | null;
  worldRevision: string | undefined;
  currentTrackId: string | null;
  canManage: boolean;
  playing: boolean;
  elapsedMs: number;
  playlistReady: boolean;
  repeatMode: RadioRepeatMode;
  volume: number;
  pending: boolean;
  onClose: () => void;
  onChange: (playlist?: RadioPlaylist, expectedRevision?: string) => void;
  onVolume: (value: number) => void;
  onToggle: () => void;
  onControl: (control: RadioControl) => void;
  playlistError: boolean;
}) {
  const [notice, setNotice] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [discOpen, setDiscOpen] = useState(false);
  const [deleteTrack, setDeleteTrack] = useState<RadioDiscTrack | RadioTrack | null>(null);
  const [working, setWorking] = useState(false);
  const showPending = useDelayedLoading(pending);
  const showWorking = useDelayedLoading(working);
  const [draggedTrackId, setDraggedTrackId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ trackId: string; after: boolean } | null>(null);
  const [hoverMs, setHoverMs] = useState<number | null>(null);
  const [dragMs, setDragMs] = useState<number | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  const activePointer = useRef<number | null>(null);
  const dragTrack = useRef<string | null>(null);
  const workingRef = useRef(false);
  const lastNonzeroVolume = useRef(volume > 0 ? volume : 40);
  const items = playlist?.items ?? [];
  const matchedIndex =
    currentTrackId === null ? -1 : items.findIndex((item) => item.trackId === currentTrackId);
  const currentIndex = matchedIndex >= 0 ? matchedIndex : 0;
  const currentTrack = items[currentIndex];
  const trackDurationMs = currentTrack?.durationMs ?? Math.round(bundledTrack.durationSeconds * 1000);
  const trackId = currentTrack?.trackId ?? bundledTrack.key;
  const currentTitle = currentTrack?.title ?? bundledTrack.title;
  const currentAuthor =
    currentTrack?.kind === "disc"
      ? currentTrack.artist
      : currentTrack?.kind === "uploaded"
        ? "Bài nhạc riêng"
        : bundledTrack.author;
  const editableTracks = items.filter((item) => item.kind !== "built_in");
  const uploadCount = editableTracks.filter((item) => item.kind === "uploaded").length;
  const waiting = pending && !showPending;
  const addDisabled = uploadCount >= 20 || !playlist;
  const nextDisabled =
    !playing ||
    !playlistReady ||
    items.length < 2 ||
    (currentIndex >= items.length - 1 && repeatMode === "off");
  const canSeek = playing && canManage && playlistReady && trackDurationMs > 0;
  const seekEnabled = canSeek && !pending;
  const currentElapsedMs = clamp(elapsedMs, 0, trackDurationMs);
  const displayedElapsedMs = dragMs ?? currentElapsedMs;
  const playedRatio = trackDurationMs > 0 ? (displayedElapsedMs / trackDurationMs) * 100 : 0;
  const hoverRatio = hoverMs === null || trackDurationMs <= 0 ? 0 : (hoverMs / trackDurationMs) * 100;
  const safeVolume = clamp(volume, 0, 100);

  useEffect(() => {
    if (safeVolume > 0) lastNonzeroVolume.current = safeVolume;
  }, [safeVolume]);

  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true });
  }, []);

  async function saveOrder(trackIds: string[]) {
    if (workingRef.current) return;
    const expectedRevision = worldRevision;
    workingRef.current = true;
    setWorking(true);
    setNotice("");
    setAnnouncement("");
    try {
      const confirmed = await api.orderRadioTracks(spaceId, trackIds);
      onChange(confirmed, expectedRevision);
      setAnnouncement("Đã cập nhật thứ tự danh sách phát.");
    } catch (error) {
      setNotice(radioPlaylistError(error, "Không cập nhật được danh sách phát. Hãy thử lại."));
      onChange();
    } finally {
      workingRef.current = false;
      setWorking(false);
    }
  }

  function moveTrack(trackIdToMove: string, destination: number) {
    const order = editableTracks.map((track) => track.trackId);
    const source = order.indexOf(trackIdToMove);
    if (source < 0 || destination < 0 || destination >= order.length || destination === source) return;
    const [moved] = order.splice(source, 1);
    if (!moved) return;
    order.splice(destination, 0, moved);
    void saveOrder(order);
  }

  function dragOver(event: DragEvent<HTMLLIElement>, targetTrackId: string) {
    if (!draggedTrackId || targetTrackId === draggedTrackId || targetTrackId === items[0]?.trackId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    const bounds = event.currentTarget.getBoundingClientRect();
    setDropTarget({ trackId: targetTrackId, after: event.clientY >= bounds.top + bounds.height / 2 });
  }

  function dropTrack(event: DragEvent<HTMLLIElement>, targetTrackId: string) {
    const sourceId = draggedTrackId;
    if (!sourceId || sourceId === targetTrackId || targetTrackId === items[0]?.trackId) return;
    event.preventDefault();
    const source = editableTracks.findIndex((track) => track.trackId === sourceId);
    const target = editableTracks.findIndex((track) => track.trackId === targetTrackId);
    if (source < 0 || target < 0) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const after = event.clientY >= bounds.top + bounds.height / 2;
    let destination = target + (after ? 1 : 0);
    if (source < destination) destination -= 1;
    clearDrag();
    moveTrack(sourceId, destination);
  }

  function clearDrag() {
    setDraggedTrackId(null);
    setDropTarget(null);
  }

  function updateSeek(positionMs: number) {
    if (!seekEnabled) return;
    onControl({ action: "seek", trackId, offsetMs: clamp(positionMs, 0, trackDurationMs - 1) });
    setHoverMs(null);
    setDragMs(null);
  }

  function handleSeekPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!seekEnabled || event.button !== 0 || activePointer.current !== null) return;
    event.preventDefault();
    event.currentTarget.focus();
    activePointer.current = event.pointerId;
    dragTrack.current = trackId;
    event.currentTarget.setPointerCapture(event.pointerId);
    const position = rangePosition(event, trackDurationMs);
    setDragMs(position);
    setHoverMs(position);
  }

  function handleSeekPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!seekEnabled || (activePointer.current === null && event.buttons !== 0)) return;
    const position = rangePosition(event, trackDurationMs);
    setHoverMs(position);
    if (activePointer.current === event.pointerId) setDragMs(position);
  }

  function handleSeekPointerUp(event: PointerEvent<HTMLDivElement>) {
    if (activePointer.current !== event.pointerId) return;
    const position = rangePosition(event, trackDurationMs);
    activePointer.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    setDragMs(null);
    setHoverMs(null);
    if (dragTrack.current === trackId) updateSeek(position);
  }

  function handleSeekPointerCancel(event: PointerEvent<HTMLDivElement>) {
    if (activePointer.current !== event.pointerId) return;
    activePointer.current = null;
    setDragMs(null);
    setHoverMs(null);
  }

  function handleSeekKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!seekEnabled) return;
    const nextPosition = {
      ArrowLeft: currentElapsedMs - 5000,
      ArrowDown: currentElapsedMs - 5000,
      ArrowRight: currentElapsedMs + 5000,
      ArrowUp: currentElapsedMs + 5000,
      Home: 0,
      End: trackDurationMs,
    }[event.key];
    if (event.key === "Escape" && activePointer.current !== null) {
      event.preventDefault();
      activePointer.current = null;
      setDragMs(null);
      setHoverMs(null);
      return;
    }
    if (nextPosition !== undefined) {
      event.preventDefault();
      updateSeek(nextPosition);
    }
  }

  function stopGameKeys(event: KeyboardEvent<HTMLElement>) {
    if (event.metaKey || event.ctrlKey || event.altKey || event.key === "F6") return;
    const targetHasKeyboardLayer =
      event.target instanceof Element &&
      Boolean(
        event.target.closest(
          'input, textarea, select, [contenteditable="true"], [role="menu"], [role="dialog"], [role="alertdialog"]',
        ),
      );
    if (
      event.key === "Escape" &&
      !event.defaultPrevented &&
      !targetHasKeyboardLayer &&
      !addOpen &&
      !discOpen &&
      deleteTrack === null
    ) {
      event.preventDefault();
      onClose();
    }
    event.stopPropagation();
  }

  const repeatItems: MenuItem[] = (
    [
      ["all", "Lặp danh sách"],
      ["one", "Lặp một bài"],
      ["off", "Tắt lặp"],
    ] as const
  ).map(([mode, label]) => ({
    key: mode,
    label,
    checked: repeatMode === mode,
    disabled: pending,
    onSelect: () => onControl({ action: "repeat", mode }),
  }));

  return (
    <aside
      className={styles.panel}
      data-playing={playing || undefined}
      aria-label="Radio"
      tabIndex={-1}
      ref={panelRef}
      onKeyDown={stopGameKeys}
    >
      <header className={styles.bar}>
        <h1>Radio</h1>
        <Icon icon={Coffee} size={20} />
        <Button
          variant="icon"
          size="sm"
          className={styles.closeButton}
          aria-label="Đóng"
          tooltip="Đóng"
          onClick={onClose}
        >
          <Icon icon={X} size={20} />
        </Button>
      </header>
      <section className={styles.deck} aria-label="Trình phát">
        <div className={styles.now}>
          <div className={styles.art} aria-hidden="true">
            <span className={styles.cassette} />
          </div>
          <div className={styles.meta}>
            <div className={styles.status} data-playing={playing || undefined}>
              {playing ? "Đang phát" : "Radio đang tắt"}
            </div>
            <h2 className={styles.song} title={currentTitle}>
              {currentTitle}
            </h2>
            <div className={styles.author}>{currentAuthor}</div>
          </div>
          <Menu
            align="end"
            items={repeatItems}
            trigger={
              <button
                type="button"
                className={`${styles.round} ${styles.repeatButton}`}
                data-mode={repeatMode}
                aria-label={`Chế độ lặp: ${repeatLabel(repeatMode)}`}
                title={repeatLabel(repeatMode)}
                disabled={pending}
                data-waiting={waiting || undefined}
              >
                <Icon icon={repeatIcon(repeatMode)} size={20} />
              </button>
            }
          />
          <Button
            variant="primary"
            shape="pill"
            size="md"
            className={styles.playButton}
            aria-label={playing ? "Tắt radio trong xóm" : "Bật radio trong xóm"}
            title={playing ? "Tắt radio trong xóm" : "Bật radio trong xóm"}
            disabled={pending}
            data-waiting={waiting || undefined}
            onClick={onToggle}
          >
            <Icon icon={playing ? Square : Play} size={20} />
          </Button>
          <Button
            variant="icon"
            size="sm"
            className={`${styles.round} ${styles.nextButton}`}
            aria-label="Bài tiếp theo"
            tooltip="Bài tiếp theo"
            disabled={pending || nextDisabled}
            data-waiting={(waiting && !nextDisabled) || undefined}
            onClick={() => onControl({ action: "next" })}
          >
            <Icon icon={SkipForward} size={20} />
          </Button>
        </div>
        <div className={styles.timeline}>
          <span>{formatTime(displayedElapsedMs)}</span>
          {canSeek ? (
            <div
              className={styles.progress}
              role="slider"
              aria-disabled={pending}
              aria-label="Tua bài nhạc"
              aria-valuemin={0}
              aria-valuemax={trackDurationMs}
              aria-valuenow={displayedElapsedMs}
              aria-valuetext={`${formatTime(displayedElapsedMs)} / ${formatTime(trackDurationMs)}`}
              tabIndex={0}
              style={
                {
                  "--played": `${playedRatio}%`,
                  "--preview": `${hoverRatio}%`,
                } as CSSProperties
              }
              onPointerDown={handleSeekPointerDown}
              onPointerMove={handleSeekPointerMove}
              onPointerUp={handleSeekPointerUp}
              onPointerCancel={handleSeekPointerCancel}
              onLostPointerCapture={handleSeekPointerCancel}
              onPointerLeave={() => {
                if (activePointer.current === null) setHoverMs(null);
              }}
              onKeyDown={handleSeekKeyDown}
            >
              {hoverMs !== null ? (
                <span className={styles.seekTip} aria-hidden="true">
                  {formatTime(hoverMs)}
                </span>
              ) : null}
            </div>
          ) : (
            <div
              className={styles.progress}
              role="progressbar"
              aria-label="Tiến trình phát"
              aria-valuemin={0}
              aria-valuemax={trackDurationMs}
              aria-valuenow={displayedElapsedMs}
              aria-valuetext={`${formatTime(displayedElapsedMs)} / ${formatTime(trackDurationMs)}`}
              style={{ "--played": `${playedRatio}%` } as CSSProperties}
            />
          )}
          <span>{formatTime(trackDurationMs)}</span>
        </div>
        <div className={styles.volume}>
          <Button
            variant="icon"
            size="sm"
            className={styles.volumeButton}
            aria-label={safeVolume > 0 ? "Tắt tiếng của bạn" : "Bật tiếng của bạn"}
            tooltip={safeVolume > 0 ? "Tắt tiếng của bạn" : "Bật tiếng của bạn"}
            onClick={() => onVolume(safeVolume > 0 ? 0 : lastNonzeroVolume.current)}
          >
            <Icon icon={safeVolume > 0 ? Volume2 : VolumeX} size={20} />
          </Button>
          <label htmlFor="radio-volume">Âm lượng của bạn</label>
          <input
            id="radio-volume"
            className={styles.volumeRange}
            type="range"
            min={0}
            max={100}
            value={safeVolume}
            onChange={(event) => {
              const nextVolume = Number(event.currentTarget.value);
              if (nextVolume > 0) lastNonzeroVolume.current = nextVolume;
              onVolume(nextVolume);
            }}
            style={{ "--at": `${safeVolume}%` } as CSSProperties}
          />
          <output htmlFor="radio-volume" className={styles.level}>
            {safeVolume}%
          </output>
        </div>
        {notice ? (
          <p className={styles.notice} role="alert" aria-live="assertive">
            {notice}
          </p>
        ) : null}
      </section>
      <section className={styles.playlistSection} aria-label="Danh sách phát">
        <div className={styles.playlistHeading}>
          <div className={styles.playlistHeadingTitle}>
            <h2 tabIndex={-1}>Danh sách phát</h2>
            {playlist ? <span className={styles.trackCount}>{playlist.items.length} bài</span> : null}
          </div>
          {canManage ? (
            <Button
              variant="primary"
              shape="pill"
              size="sm"
              className={styles.addButton}
              disabled={working || addDisabled}
              data-waiting={(working && !showWorking && !addDisabled) || undefined}
              onClick={() => setAddOpen(true)}
            >
              <Icon icon={Music2} size={16} />
              <span>Thêm bài</span>
            </Button>
          ) : null}
        </div>
        {canManage && uploadCount >= 20 ? <p className={styles.limitNote}>Đã đủ 20 bài nhạc riêng.</p> : null}
        {playlistError ? (
          <div className={styles.playlistError} role="alert">
            <p>Không tải được danh sách phát. Hãy thử lại.</p>
            <Button size="sm" onClick={() => onChange()}>
              Thử lại
            </Button>
          </div>
        ) : null}
        {playlist ? (
          <ol className={styles.trackList} aria-label="Danh sách phát">
            {playlist.items.map((track, itemIndex) => {
              const isCurrent = itemIndex === currentIndex;
              const isBuiltIn = track.kind === "built_in";
              const editableIndex = itemIndex - 1;
              const canEdit = canManage && !isBuiltIn;
              const isDragging = draggedTrackId === track.trackId;
              const marker = dropTarget?.trackId === track.trackId ? dropTarget : null;
              const menuItems: MenuItem[] = [
                {
                  key: "up",
                  label: "Di chuyển lên",
                  icon: ArrowUp,
                  disabled: editableIndex <= 0 || working,
                  onSelect: () => moveTrack(track.trackId, editableIndex - 1),
                },
                {
                  key: "down",
                  label: "Di chuyển xuống",
                  icon: ArrowDown,
                  disabled: editableIndex >= editableTracks.length - 1 || working,
                  onSelect: () => moveTrack(track.trackId, editableIndex + 1),
                },
                {
                  key: "remove",
                  label: track.kind === "disc" ? "Gỡ khỏi Radio" : "Xoá bài",
                  icon: Trash2,
                  danger: true,
                  disabled: working,
                  onSelect: () => {
                    if (track.kind !== "built_in") setDeleteTrack(track);
                  },
                },
              ];
              return (
                <li
                  key={track.trackId}
                  className={`${styles.trackRow} ${isCurrent ? styles.trackRowCurrent : ""} ${isDragging ? styles.trackRowDragging : ""} ${marker?.after ? styles.dropAfter : ""} ${marker && !marker.after ? styles.dropBefore : ""}`}
                  aria-current={isCurrent ? "true" : undefined}
                  draggable={canEdit && !working}
                  onDragStart={(event) => {
                    if (!canEdit || working) {
                      event.preventDefault();
                      return;
                    }
                    setDraggedTrackId(track.trackId);
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/plain", track.trackId);
                  }}
                  onDragOver={(event) => dragOver(event, track.trackId)}
                  onDrop={(event) => dropTrack(event, track.trackId)}
                  onDragEnd={clearDrag}
                >
                  <span
                    className={`${styles.trackMark} ${isBuiltIn ? styles.trackMarkLocked : ""}`}
                    aria-hidden="true"
                  >
                    <Icon icon={isBuiltIn ? LockKeyhole : canEdit ? GripVertical : Music2} size={16} />
                  </span>
                  <button
                    type="button"
                    className={styles.trackSelectButton}
                    aria-label={`Phát ${track.title} cho mọi người`}
                    disabled={pending || working || !playlistReady}
                    onClick={() => {
                      if (playing && isCurrent) return;
                      onControl({ action: "select", trackId: track.trackId });
                    }}
                  >
                    <span className={styles.trackMain}>
                      {isCurrent ? (
                        <span className={styles.currentIndicator} aria-hidden="true">
                          <Icon icon={AudioLines} size={16} />
                        </span>
                      ) : null}
                      {track.kind === "disc" ? <Icon icon={Disc3} size={16} /> : null}{" "}
                      <span className={styles.trackTitle} title={track.title}>
                        {track.title}
                      </span>
                      {isBuiltIn ? <span className={styles.defaultLabel}>Mặc định</span> : null}
                    </span>
                    <span className={styles.trackDuration}>
                      <span className={styles.visuallyHidden}>Thời lượng </span>
                      {formatTime(track.durationMs)}
                    </span>
                  </button>
                  {canEdit ? (
                    <Menu
                      align="end"
                      items={menuItems}
                      trigger={
                        <button
                          type="button"
                          className={styles.trackMenuButton}
                          aria-label={`Thao tác với ${track.title}`}
                          title={`Thao tác với ${track.title}`}
                        >
                          <Icon icon={Ellipsis} size={20} />
                        </button>
                      }
                    />
                  ) : null}
                </li>
              );
            })}
          </ol>
        ) : !playlistError ? (
          <p className={styles.playlistLoading} role="status">
            Đang tải danh sách phát…
          </p>
        ) : null}
        <span className={styles.screenReaderStatus} role="status" aria-live="polite" aria-atomic="true">
          {announcement}
        </span>
      </section>
      <footer className={styles.footer}>
        <span className={styles.slots}>{canManage ? `${uploadCount} / 20 bài nhạc riêng` : null}</span>
        <Button variant="ghost" size="sm" className={styles.shopButton} onClick={() => setDiscOpen(true)}>
          <Icon icon={Disc3} size={16} />
          <span>Đĩa nhạc</span>
          <Icon icon={ChevronRight} size={16} className={styles.chevron} />
        </Button>
      </footer>
      <RadioAddTrackDialog
        spaceId={spaceId}
        open={addOpen}
        onOpenChange={setAddOpen}
        onComplete={() => {
          onChange();
          setAnnouncement("Đã thêm bài nhạc.");
        }}
      />
      <RadioDeleteTrackDialog
        track={deleteTrack}
        open={deleteTrack !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTrack(null);
        }}
        onDeleted={() => {
          setDeleteTrack(null);
          onChange();
          setAnnouncement(deleteTrack?.kind === "disc" ? "Đã gỡ đĩa khỏi Radio." : "Đã xoá bài nhạc.");
        }}
      />
      <RadioDiscDialog
        spaceId={spaceId}
        open={discOpen}
        onOpenChange={setDiscOpen}
        onPlaylistChange={(confirmed) => {
          onChange(confirmed, worldRevision);
          setDiscOpen(false);
          setAnnouncement("Đã thêm đĩa vào Radio.");
        }}
      />
    </aside>
  );
}
