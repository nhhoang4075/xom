"use client";

import { Badge, Button, Icon, Menu, type MenuItem } from "@xom/ui";
import {
  Archive,
  CalendarDays,
  ChevronDown,
  Coins,
  Ellipsis,
  Eye,
  EyeOff,
  Hammer,
  LocateFixed,
  type LucideIcon,
  MessageCircle,
  Mic,
  MicOff,
  MonitorUp,
  Settings,
  ShoppingBag,
  Smile,
  Timer,
  Users,
  Video,
  VideoOff,
} from "lucide-react";
import { type KeyboardEvent, useState } from "react";
import { Soon } from "#src/components/soon.tsx";
import { soonMenuItem } from "#src/components/soon-menu-item.ts";
import { usePhone } from "#src/hooks/use-media-query.ts";
import type { FocusChip } from "#src/lib/world/focus-state.ts";
import { useMedia } from "#src/providers/use-media.ts";
import { ChangePositionDialog } from "./change-position-dialog.tsx";
import { DeviceSettingsDialog } from "./device-settings-dialog.tsx";
import styles from "./dock.module.css";
import surface from "./hud-surface.module.css";
import { PANEL_TITLES, type PanelId } from "./side-panel-state.ts";

function moveFocusWithArrows(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  const buttons = [
    ...e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled):not([data-arrow])"),
  ];
  const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
  if (at < 0) return;
  e.preventDefault();
  const step = e.key === "ArrowRight" ? 1 : -1;
  buttons[(at + step + buttons.length) % buttons.length]?.focus();
}

type Tone = "on" | "off" | "error";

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

function SoonButton({ label, icon }: { label: string; icon: LucideIcon }) {
  return (
    <span className={styles.item}>
      <Soon>
        <Button variant="icon" size="md" shape="pill" className={styles.button} aria-label={label} disabled>
          <Icon icon={icon} />
        </Button>
      </Soon>
    </span>
  );
}

export function Dock({
  panel,
  unread,
  onToggle,
  hudHidden,
  onToggleHud,
  onChangePosition,
  changePositionOpen,
  onChangePositionOpenChange,
  changePositionWaiting = false,
  changePositionError = null,
  changePositionCooldownSeconds = 0,
  focusChip = null,
  focusWaiting = false,
  onStartFocus,
  onStopFocus,
}: {
  panel: PanelId | null;
  unread: number;
  onToggle: (id: PanelId, from: HTMLElement) => void;
  hudHidden: boolean;
  onToggleHud: () => void;
  onChangePosition?: (() => void) | undefined;
  changePositionOpen?: boolean;
  onChangePositionOpenChange?: ((open: boolean) => void) | undefined;
  changePositionWaiting?: boolean;
  changePositionError?: string | null;
  changePositionCooldownSeconds?: number;
  focusChip?: FocusChip | null;
  focusWaiting?: boolean;
  onStartFocus?: (() => void) | undefined;
  onStopFocus?: (() => void) | undefined;
}) {
  const media = useMedia();
  const phone = usePhone();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [internalPositionOpen, setInternalPositionOpen] = useState(false);
  const positionOpen = changePositionOpen ?? internalPositionOpen;
  const setPositionOpen = onChangePositionOpenChange ?? setInternalPositionOpen;
  const failed = (kind: "microphone" | "camera") => media.errors.some((error) => error.kind === kind);
  const chatLabel = unread > 0 ? `${PANEL_TITLES.chat}, ${unread} tin chưa đọc` : PANEL_TITLES.chat;
  const unavailable = media.canPublish ? "" : " (chưa dùng được ở đây)";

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
          soonMenuItem("cabinet", "Tủ tài liệu", Archive),
          soonMenuItem("calendar", "Lịch", CalendarDays),
          soonMenuItem("shop", "Cửa hàng", ShoppingBag),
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
          <SoonButton label="Chia sẻ màn hình" icon={MonitorUp} />
          <SoonButton label="Biểu cảm" icon={Smile} />
          <i className={styles.separator} aria-hidden="true" />
          {focusChip ? (
            <span className={styles.focusRunning}>
              <span
                className={styles.focusChip}
                data-phase={focusChip.phase}
                role="timer"
                aria-label={
                  focusChip.phase === "break" ? focusChip.text : `Đang tập trung, ${focusChip.text}`
                }
              >
                <Icon icon={Timer} size={16} />
                <span className={styles.focusTime}>{focusChip.text}</span>
              </span>
              <Button
                shape="pill"
                size="sm"
                disabled={focusWaiting || !onStopFocus}
                onClick={() => onStopFocus?.()}
              >
                Dừng
              </Button>
            </span>
          ) : (
            <Button
              variant="accent"
              shape="pill"
              className={styles.focus}
              disabled={focusWaiting || !onStartFocus}
              onClick={() => onStartFocus?.()}
            >
              <Icon icon={Timer} size={16} />
              Bắt đầu tập trung
            </Button>
          )}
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
          <SoonButton label="Tủ tài liệu" icon={Archive} />
          <SoonButton label="Lịch" icon={CalendarDays} />
          <SoonButton label="Cửa hàng" icon={ShoppingBag} />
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
