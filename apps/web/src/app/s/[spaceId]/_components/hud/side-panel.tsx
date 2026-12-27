import { Button, Icon } from "@xom/ui";
import { ArrowLeft, X } from "lucide-react";
import type { ReactNode } from "react";
import surface from "./hud-surface.module.css";
import styles from "./side-panel.module.css";
import { PANEL_TITLES, type PanelId } from "./side-panel-state.ts";

export function SidePanel({
  open,
  onClose,
  onBack,
  backDisabled,
  chat,
  people,
  cabinet,
  calendar,
  recordings,
  shop,
  storage,
  fund,
  wallet,
  votes,
}: {
  open: PanelId | null;
  onClose: () => void;
  onBack?: () => void;
  backDisabled?: boolean;
  chat: ReactNode;
  people: ReactNode;
  cabinet?: ReactNode;
  calendar?: ReactNode;
  recordings?: ReactNode;
  shop?: ReactNode;
  storage?: ReactNode;
  fund?: ReactNode;
  wallet?: ReactNode;
  votes?: ReactNode;
}) {
  return (
    <aside
      className={`${surface.surface} ${styles.panel}`}
      aria-label={open ? PANEL_TITLES[open] : undefined}
      hidden={!open}
    >
      <span className={styles.grabber} aria-hidden="true" />
      <div className={styles.header}>
        {onBack ? (
          <Button
            variant="icon"
            size="sm"
            shape="pill"
            aria-label={open === "chat" ? "Về danh sách hội thoại" : "Quay lại danh sách sự kiện"}
            disabled={backDisabled}
            onClick={onBack}
          >
            <Icon icon={ArrowLeft} />
          </Button>
        ) : null}
        <h2 className={styles.title}>{open ? PANEL_TITLES[open] : ""}</h2>
        <Button variant="icon" size="sm" shape="pill" aria-label="Đóng" shortcut="Esc" onClick={onClose}>
          <Icon icon={X} />
        </Button>
      </div>
      <div className={styles.body} hidden={open !== "chat"}>
        {chat}
      </div>
      <div className={styles.body} hidden={open !== "people"}>
        {people}
      </div>
      <div className={styles.body} hidden={open !== "cabinet"}>
        {cabinet ?? null}
      </div>
      <div className={styles.body} hidden={open !== "calendar"}>
        {calendar ?? null}
      </div>
      {open === "recordings" ? <div className={styles.body}>{recordings}</div> : null}
      <div className={styles.body} hidden={open !== "shop"}>
        {shop}
      </div>
      {open === "storage" ? <div className={styles.body}>{storage}</div> : null}
      <div className={styles.body} hidden={open !== "fund"}>
        {fund ?? null}
      </div>
      {open === "votes" ? <div className={styles.body}>{votes}</div> : null}
      <div className={styles.body} hidden={open !== "wallet"}>
        {wallet ?? null}
      </div>
    </aside>
  );
}
