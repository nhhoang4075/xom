"use client";

import type { FocusSessionBrief } from "@xom/protocol";
import { Badge, Button, Icon, Menu, type MenuItem } from "@xom/ui";
import type { EmoteKey } from "@xom/world-view/emote";
import {
  Archive,
  CalendarDays,
  ChevronDown,
  CircleAlert,
  Coins,
  Ellipsis,
  Eye,
  EyeOff,
  Film,
  Hammer,
  LocateFixed,
  type LucideIcon,
  MessageCircle,
  Mic,
  MicOff,
  MonitorOff,
  MonitorUp,
  Settings,
  ShoppingBag,
  Timer,
  Type,
  Users,
  Video,
  VideoOff,
} from "lucide-react";
import { type KeyboardEvent, useRef, useState } from "react";
import { soonMenuItem } from "#src/components/soon-menu-item.ts";
import { useDeviceSettings } from "#src/hooks/use-device-settings.ts";
import { usePhone } from "#src/hooks/use-media-query.ts";
import { formatFocusElapsed } from "#src/lib/world/focus-session-display.ts";
import { useMedia } from "#src/providers/use-media.ts";
import { ChangePositionDialog } from "./change-position-dialog.tsx";
import { DeviceSettingsDialog } from "./device-settings-dialog.tsx";
import styles from "./dock.module.css";
import { EmoteMenu } from "./emote-menu.tsx";
import surface from "./hud-surface.module.css";
import { PANEL_TITLES, type PanelId } from "./side-panel-state.ts";

function moveFocusWithArrows(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  const buttons = Array.from(
    e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled):not([data-arrow])"),
  );
  const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
  if (at < 0) return;
  e.preventDefault();
  const step = e.key === "ArrowRight" ? 1 : -1;
  buttons[(at + step + buttons.length) % buttons.length]?.focus();
}

type Tone = "on" | "off" | "error" | "sharing";

function DockButton({
  label,
  icon,
  tooltip,
  shortcut,
  tone,
  pressed,
  disabled,
  onClick,
  children,
}: {
  label: string;
  icon: LucideIcon;
  tooltip?: string;
  shortcut?: string;
  tone?: Tone;
  pressed?: boolean;
  disabled?: boolean;
  onClick?: (button: HTMLButtonElement) => void;
  children?: React.ReactNode;
}) {
  const phone = usePhone();
  return (
    <span className={styles.item}>
      <Button
        variant="icon"
        size={phone ? "lg" : "md"}
        shape="pill"
        className={styles.button}
        data-tone={tone}
        aria-label={label}
        tooltip={tooltip ?? label}
        {...(shortcut ? { shortcut } : {})}
        {...(pressed === undefined ? {} : { "aria-pressed": pressed })}
        disabled={disabled}
        onClick={(e) => onClick?.(e.currentTarget)}
      >
        <Icon icon={icon} />
      </Button>
      {children}
    </span>
  );
}

function FocusSessionControl({
  focusSession,
  focusNow,
  waiting,
  onStart,
  onStop,
}: {
  focusSession: FocusSessionBrief | null;
  focusNow: number;
  waiting: boolean;
  onStart?: (() => void) | undefined;
  onStop?: (() => void) | undefined;
}) {
  if (!focusSession) {
    return (
      <Button
        variant="accent"
        size="md"
        shape="pill"
        className={styles.focus}
        disabled={waiting || !onStart}
        aria-label="Bắt đầu tập trung"
        onClick={onStart}
      >
        <Icon icon={Timer} size={16} />
        Bắt đầu tập trung
      </Button>
    );
  }

  const elapsed = formatFocusElapsed(focusNow - focusSession.startedAt);
  return (
    <span className={styles.focusActive} data-focus-session="">
      <span className={styles.focusReadout} role="timer" aria-label={`Tập trung ${elapsed}`} aria-live="off">
        <Icon icon={Timer} size={16} />
        {elapsed}
      </span>
      <Button
        variant="secondary"
        size="md"
        shape="pill"
        disabled={waiting || !onStop}
        aria-label="Dừng phiên tập trung"
        onClick={onStop}
      >
        Dừng
      </Button>
    </span>
  );
}

export function Dock({
  panel,
  unread,
  onToggle,
  hudHidden,
  onToggleHud,
  pingArmed = false,
  onTogglePing,
  onChangePosition,
  changePositionOpen,
  onChangePositionOpenChange,
  changePositionWaiting = false,
  changePositionError = null,
  changePositionCooldownSeconds = 0,
  inZone = false,
  onEmote,
  focusSession = null,
  focusNow = Date.now(),
  focusWaiting = false,
  onStartFocus,
  onStopFocus,
}: {
  panel: PanelId | null;
  unread: number;
  onToggle: (id: PanelId, from: HTMLElement) => void;
  hudHidden: boolean;
  onToggleHud: () => void;
  pingArmed?: boolean;
  onTogglePing?: (() => void) | undefined;
  onChangePosition?: (() => void) | undefined;
  changePositionOpen?: boolean;
  onChangePositionOpenChange?: ((open: boolean) => void) | undefined;
  changePositionWaiting?: boolean;
  changePositionError?: string | null;
  changePositionCooldownSeconds?: number;
  inZone?: boolean;
  onEmote?: ((emoteKey: EmoteKey) => void) | undefined;
  focusSession?: FocusSessionBrief | null;
  focusNow?: number;
  focusWaiting?: boolean;
  onStartFocus?: (() => void) | undefined;
  onStopFocus?: (() => void) | undefined;
}) {
  const media = useMedia();
  const phone = usePhone();
  const [, patchDevice] = useDeviceSettings();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [internalPositionOpen, setInternalPositionOpen] = useState(false);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const positionOpen = changePositionOpen ?? internalPositionOpen;
  const setPositionOpen = onChangePositionOpenChange ?? setInternalPositionOpen;
  const failed = (kind: "microphone" | "camera" | "screen") =>
    media.errors.some((error) => error.kind === kind);
  const chatLabel = unread > 0 ? `${PANEL_TITLES.chat}, ${unread} tin chưa đọc` : PANEL_TITLES.chat;
  const unavailable = media.canPublish ? "" : " (chưa dùng được ở đây)";
  const screenShareItems: MenuItem[] = [
    {
      key: "text",
      label: "Ưu tiên độ nét",
      icon: Type,
      onSelect: () => {
        patchDevice({ screenShareMode: "text" });
        media.startScreenShare("text");
      },
    },
    {
      key: "video",
      label: "Ưu tiên độ mượt",
      icon: Film,
      onSelect: () => {
        patchDevice({ screenShareMode: "video" });
        media.startScreenShare("video");
      },
    },
  ];
  const focusElapsed = focusSession ? formatFocusElapsed(focusNow - focusSession.startedAt) : "";

  const arrow = (
    <button
      type="button"
      data-arrow=""
      className={styles.arrow}
      aria-label="Cài đặt thiết bị"
      onClick={() => setSettingsOpen(true)}
    >
      <ChevronDown size={10} strokeWidth={2} aria-hidden="true" />
    </button>
  );

  const moreItems: MenuItem[] = [
    ...(phone
      ? [
          {
            key: "cabinet",
            label: PANEL_TITLES.cabinet,
            icon: Archive,
            onSelect: () => {
              if (moreButtonRef.current) onToggle("cabinet", moreButtonRef.current);
            },
          },
          {
            key: "calendar",
            label: PANEL_TITLES.calendar,
            icon: CalendarDays,
            onSelect: () => {
              if (moreButtonRef.current) onToggle("calendar", moreButtonRef.current);
            },
          },
          {
            key: "shop",
            label: PANEL_TITLES.shop,
            icon: ShoppingBag,
            onSelect: () => {
              if (moreButtonRef.current) onToggle("shop", moreButtonRef.current);
            },
          },
        ]
      : []),
    ...(phone && onTogglePing
      ? [
          {
            key: "map-ping",
            label: pingArmed ? "Huỷ ping bản đồ" : "Ping bản đồ",
            icon: CircleAlert,
            onSelect: onTogglePing,
          },
        ]
      : []),
    {
      key: "recordings",
      label: PANEL_TITLES.recordings,
      icon: Film,
      onSelect: () => {
        if (moreButtonRef.current) onToggle("recordings", moreButtonRef.current);
      },
    },
    ...(phone
      ? [
          {
            key: "focus",
            label: focusSession ? `Dừng tập trung · ${focusElapsed}` : "Bắt đầu tập trung",
            icon: Timer,
            disabled: focusWaiting || (focusSession ? !onStopFocus : !onStartFocus),
            onSelect: () => {
              if (focusWaiting) return;
              if (focusSession) onStopFocus?.();
              else onStartFocus?.();
            },
          },
        ]
      : []),
    soonMenuItem("fund", "Quỹ xóm", Coins),
    ...(phone ? [] : [soonMenuItem("edit", "Chỉnh đồ vật", Hammer)]),
    {
      key: "hud",
      label: hudHidden ? "Hiện giao diện (H)" : "Ẩn giao diện (H)",
      icon: hudHidden ? Eye : EyeOff,
      onSelect: onToggleHud,
    },
    ...(onChangePosition
      ? [{ key: "position", label: "Đổi vị trí", icon: LocateFixed, onSelect: () => setPositionOpen(true) }]
      : []),
    { key: "devices", label: "Cài đặt thiết bị", icon: Settings, onSelect: () => setSettingsOpen(true) },
  ];

  return (
    <div
      className={`${surface.surface} ${surface.pill} ${styles.dock}`}
      role="toolbar"
      data-dock=""
      aria-label="Thanh điều khiển"
      onKeyDown={moveFocusWithArrows}
    >
      <DockButton
        label={`Micro${unavailable}`}
        icon={media.localMic ? Mic : MicOff}
        tooltip={media.localMic ? "Tắt micro" : "Bật micro"}
        shortcut="M"
        tone={failed("microphone") ? "error" : media.localMic ? "on" : "off"}
        pressed={media.localMic}
        disabled={!media.canPublish}
        onClick={media.toggleMic}
      >
        {arrow}
      </DockButton>
      <DockButton
        label={`Camera${unavailable}`}
        icon={media.localCamera ? Video : VideoOff}
        tooltip={media.localCamera ? "Tắt camera" : "Bật camera"}
        shortcut="C"
        tone={failed("camera") ? "error" : media.localCamera ? "on" : "off"}
        pressed={media.localCamera}
        disabled={!media.canPublish}
        onClick={media.toggleCamera}
      >
        {arrow}
      </DockButton>
      {phone ? null : (
        <>
          {media.localScreenShare ? (
            <DockButton
              label="Dừng chia sẻ"
              tooltip="Dừng chia sẻ"
              icon={MonitorOff}
              tone="sharing"
              pressed
              onClick={media.stopScreenShare}
            />
          ) : media.canShareScreen ? (
            <span className={styles.item}>
              <Menu
                align="start"
                items={screenShareItems}
                trigger={
                  <Button
                    variant="icon"
                    size="md"
                    shape="pill"
                    className={styles.button}
                    data-tone={failed("screen") ? "error" : undefined}
                    aria-label="Chia sẻ màn hình"
                    tooltip="Chia sẻ màn hình"
                  >
                    <Icon icon={MonitorUp} />
                  </Button>
                }
              />
            </span>
          ) : (
            <DockButton
              label={inZone ? "Chia sẻ màn hình" : "Chia sẻ màn hình (chỉ dùng trong phòng)"}
              tooltip={inZone ? "Chia sẻ màn hình" : "Chia sẻ màn hình (chỉ dùng trong phòng)"}
              icon={MonitorUp}
              disabled
            />
          )}
          <EmoteMenu onSend={onEmote} />
          {onTogglePing ? (
            <DockButton
              label={pingArmed ? "Huỷ ping bản đồ" : "Ping bản đồ"}
              icon={CircleAlert}
              shortcut="G"
              pressed={pingArmed}
              onClick={onTogglePing}
            />
          ) : (
            <DockButton label="Ping bản đồ" icon={CircleAlert} disabled />
          )}
          <i className={styles.separator} aria-hidden="true" />
          <FocusSessionControl
            focusSession={focusSession}
            focusNow={focusNow}
            waiting={focusWaiting}
            onStart={onStartFocus}
            onStop={onStopFocus}
          />
          <i className={styles.separator} aria-hidden="true" />
        </>
      )}
      <DockButton
        label={chatLabel}
        icon={MessageCircle}
        tooltip={PANEL_TITLES.chat}
        pressed={panel === "chat"}
        onClick={(button) => onToggle("chat", button)}
      >
        {unread > 0 ? (
          <Badge variant="count" count={unread} className={styles.badge} aria-hidden="true" />
        ) : null}
      </DockButton>
      <DockButton
        label={PANEL_TITLES.people}
        icon={Users}
        pressed={panel === "people"}
        onClick={(button) => onToggle("people", button)}
      />
      {phone ? null : (
        <>
          <DockButton
            label={PANEL_TITLES.cabinet}
            icon={Archive}
            pressed={panel === "cabinet"}
            onClick={(button) => onToggle("cabinet", button)}
          />
          <DockButton
            label={PANEL_TITLES.calendar}
            icon={CalendarDays}
            pressed={panel === "calendar"}
            onClick={(button) => onToggle("calendar", button)}
          />
          <DockButton
            label={PANEL_TITLES.shop}
            icon={ShoppingBag}
            pressed={panel === "shop"}
            onClick={(button) => onToggle("shop", button)}
          />
        </>
      )}
      <span className={styles.item}>
        <Menu
          align="end"
          items={moreItems}
          trigger={
            <Button
              variant="icon"
              size={phone ? "lg" : "md"}
              shape="pill"
              className={styles.button}
              ref={moreButtonRef}
              aria-label="Thêm"
              tooltip="Thêm"
            >
              <Icon icon={Ellipsis} />
            </Button>
          }
        />
      </span>
      <DeviceSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
      {onChangePosition ? (
        <ChangePositionDialog
          open={positionOpen}
          onOpenChange={setPositionOpen}
          waiting={changePositionWaiting}
          error={changePositionError}
          cooldownSeconds={changePositionCooldownSeconds}
          onConfirm={onChangePosition}
        />
      ) : null}
    </div>
  );
}
