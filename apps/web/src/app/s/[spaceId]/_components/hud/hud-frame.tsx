import type { ReactNode } from "react";
import styles from "./hud-frame.module.css";

export function HudFrame({
  start,
  strip,
  trailing,
  notices,
  alert,
  minimap,
  dock,
  panel,
  overlay,
  panelOpen,
  band,
  boardOpen = false,
  boardSidebar = false,
  noteOpen = false,
  hidden,
}: {
  start: ReactNode;
  strip: ReactNode;
  trailing: ReactNode;
  notices: ReactNode;
  alert?: ReactNode;
  minimap: ReactNode;
  dock: ReactNode;
  panel: ReactNode;
  overlay: ReactNode;
  panelOpen: boolean;
  band: boolean;
  boardOpen?: boolean;
  boardSidebar?: boolean;
  noteOpen?: boolean;
  hidden: boolean;
}) {
  return (
    <div
      className={styles.frame}
      data-panel={panelOpen || undefined}
      data-band={band || undefined}
      data-overlay={overlay ? true : undefined}
      data-board={boardOpen || noteOpen || undefined}
      data-board-sidebar={boardSidebar || undefined}
      data-note={noteOpen || undefined}
      data-hidden={hidden || undefined}
    >
      <header className={styles.start}>
        {start}
        <div className={styles.alert}>{alert}</div>
      </header>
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
