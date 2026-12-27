"use client";

import type { Rhythm } from "@xom/core/rules/focus";
import type { FocusSessionBrief, ZoneRhythm } from "@xom/protocol";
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
  Square,
  Timer,
  Type,
  Users,
  Video,
  VideoOff,
  Vote,
  Wallet,
} from "lucide-react";
import { type KeyboardEvent, useRef, useState } from "react";
import { useDeviceSettings } from "#src/hooks/use-device-settings.ts";
import { usePhone } from "#src/hooks/use-media-query.ts";
import { focusClock } from "#src/lib/world/focus-session-display.ts";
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

const RHYTHM_ORDER: readonly Rhythm[] = ["free", "25_5", "50_10"];
const RHYTHM_MENU_LABELS: Record<Rhythm, string> = {
  free: "Tự do",
  "25_5": "25 phút tập trung, 5 phút nghỉ",
  "50_10": "50 phút tập trung, 10 phút nghỉ",
};

function FocusSessionControl({
  focusSession,
  zoneRhythm,
  focusNow,
  waiting,
  defaultRhythm,
  compact,
  onStart,
  onStop,
}: {
  focusSession: FocusSessionBrief | null;
  zoneRhythm: ZoneRhythm | null;
  focusNow: number;
  waiting: boolean;
  defaultRhythm: Rhythm;
  compact: boolean;
  onStart?: ((rhythm: Rhythm) => void) | undefined;
  onStop?: (() => void) | undefined;
}) {
  if (!focusSession) {
    return (
      <Menu
        align="center"
        items={RHYTHM_ORDER.map((rhythm) => ({
          key: rhythm,
          label: RHYTHM_MENU_LABELS[rhythm] ?? rhythm,
          checked: rhythm === defaultRhythm,
          disabled: waiting || !onStart,
          onSelect: () => onStart?.(rhythm),
        }))}
        trigger={
          compact ? (
            <Button
              variant="icon"
              size="lg"
              shape="pill"
              className={styles.button}
              disabled={waiting || !onStart}
              aria-label="Bắt đầu tập trung"
              tooltip="Bắt đầu tập trung"
            >
              <Icon icon={Timer} />
            </Button>
          ) : (
            <Button
              variant="accent"
              size="md"
              shape="pill"
              className={styles.focus}
              disabled={waiting || !onStart}
              aria-label="Bắt đầu tập trung"
            >
              <Icon icon={Timer} size={16} />
              Bắt đầu tập trung
            </Button>
          )
        }
      />
    );
  }

  const clock = focusClock(focusSession, zoneRhythm, focusNow);
  const spoken = clock.label ? `${clock.label} ${clock.text}` : `Tập trung ${clock.text}`;
  return (
    <span
      className={styles.focusActive}
      data-compact={compact ? "" : undefined}
      data-focus-session=""
      data-phase={clock.phase}
      data-rhythm={focusSession.rhythm}
    >
      <span className={styles.focusReadout} role="timer" aria-label={spoken} aria-live="off">
        <Icon icon={Timer} size={16} />
        {clock.phase === "break" ? <span className={styles.focusPhase}>{clock.label}</span> : null}
        {clock.text}
      </span>
      <Button
        variant="icon"
        size="sm"
        shape="pill"
        className={styles.focusStop}
        disabled={waiting || !onStop}
        aria-label="Dừng phiên tập trung"
        tooltip="Dừng"
        onClick={onStop}
      >
        <Icon icon={Square} size={16} />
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
  zoneRhythm = null,
  defaultRhythm = "free",
  onStartFocus,
  onStopFocus,
  onEditItems,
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
  zoneRhythm?: ZoneRhythm | null;
  defaultRhythm?: Rhythm;
  onStartFocus?: ((rhythm: Rhythm) => void) | undefined;
  onStopFocus?: (() => void) | undefined;
  onEditItems?: (() => void) | undefined;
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
          {
            key: "wallet",
            label: PANEL_TITLES.wallet,
            icon: Wallet,
            onSelect: () => {
              if (moreButtonRef.current) onToggle("wallet", moreButtonRef.current);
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
    {
      key: "fund",
      label: PANEL_TITLES.fund,
      icon: Coins,
      onSelect: () => {
        if (moreButtonRef.current) onToggle("fund", moreButtonRef.current);
      },
    },
    {
      key: "votes",
      label: PANEL_TITLES.votes,
      icon: Vote,
      onSelect: () => {
        if (moreButtonRef.current) onToggle("votes", moreButtonRef.current);
      },
    },
    ...(phone || !onEditItems
      ? []
      : [{ key: "edit", label: "Chỉnh đồ vật", icon: Hammer, onSelect: onEditItems }]),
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
            zoneRhythm={zoneRhythm}
            focusNow={focusNow}
            waiting={focusWaiting}
            compact={false}
            defaultRhythm={defaultRhythm}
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
      {phone ? (
        <FocusSessionControl
          focusSession={focusSession}
          zoneRhythm={zoneRhythm}
          focusNow={focusNow}
          waiting={focusWaiting}
          defaultRhythm={defaultRhythm}
          compact
          onStart={onStartFocus}
          onStop={onStopFocus}
        />
      ) : null}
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
