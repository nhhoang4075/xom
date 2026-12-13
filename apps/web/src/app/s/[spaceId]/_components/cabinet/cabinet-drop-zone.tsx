"use client";

import { type DragEvent, type PropsWithChildren, useRef, useState } from "react";
import styles from "./cabinet-drop-zone.module.css";

export function CabinetDropZone({
  onFiles,
  disabled = false,
  children,
}: PropsWithChildren<{ onFiles: (files: File[]) => void; disabled?: boolean }>) {
  const [dragging, setDragging] = useState(false);
  const dragDepthRef = useRef(0);

  function hasFiles(event: DragEvent<HTMLDivElement>) {
    if (disabled) return false;
    return (
      Array.from(event.dataTransfer.types).includes("Files") ||
      Array.from(event.dataTransfer.items).some((item) => item.kind === "file")
    );
  }

  function enter(event: DragEvent<HTMLDivElement>) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    setDragging(true);
  }

  function over(event: DragEvent<HTMLDivElement>) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  }

  function leave(event: DragEvent<HTMLDivElement>) {
    if (!dragging) return;
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragging(false);
  }

  function drop(event: DragEvent<HTMLDivElement>) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepthRef.current = 0;
    setDragging(false);
    const files = Array.from(event.dataTransfer.files);
    if (files.length > 0) onFiles(files);
  }

  return (
    <section
      className={styles.root}
      aria-label={disabled ? undefined : "Thả tệp để tải lên"}
      data-dragging={(dragging && !disabled) || undefined}
      onDragEnter={enter}
      onDragOver={over}
      onDragLeave={leave}
      onDrop={drop}
    >
      {children}
      <div className={styles.overlay} role="status" aria-live="polite" aria-hidden={!dragging || disabled}>
        <span className={styles.overlayLabel}>Thả tệp để tải lên</span>
      </div>
    </section>
  );
}
