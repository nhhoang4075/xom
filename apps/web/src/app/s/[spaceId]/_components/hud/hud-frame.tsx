import type { ReactNode } from "react";
import styles from "./hud-frame.module.css";
import type { PanelId } from "./side-panel-state.ts";

export function HudFrame({
  start,
  strip,
  trailing,
  notices,
  minimap,
  dock,
  panel,
  overlay,
  panelOpen,
  panelId,
  band,
  boardOpen = false,
  boardSidebar = false,
  hidden,
}: {
  start: ReactNode;
  strip: ReactNode;
  trailing: ReactNode;
  notices: ReactNode;
  minimap: ReactNode;
  dock: ReactNode;
  panel: ReactNode;
  overlay: ReactNode;
  panelOpen: boolean;
  panelId?: PanelId | null;
  band: boolean;
  boardOpen?: boolean;
  boardSidebar?: boolean;
  hidden: boolean;
}) {
  return (
    <div
      className={styles.frame}
      data-panel={panelOpen || undefined}
      data-wide-panel={panelId === "cabinet" || undefined}
      data-band={band || undefined}
      data-board={boardOpen || undefined}
      data-board-sidebar={boardSidebar || undefined}
      data-hidden={hidden || undefined}
    >
      <header className={styles.start}>{start}</header>
      <div className={styles.strip}>{strip}</div>
      <div className={styles.trailing}>{trailing}</div>
      <div className={styles.notices}>{notices}</div>
      <div className={styles.minimap}>{minimap}</div>
      <div className={styles.dock}>{dock}</div>
      {overlay ? (
        <>
          <div className={styles.scrim} />
          <div className={styles.overlay}>{overlay}</div>
        </>
      ) : null}
      <div className={styles.panel}>{panel}</div>
    </div>
  );
}
