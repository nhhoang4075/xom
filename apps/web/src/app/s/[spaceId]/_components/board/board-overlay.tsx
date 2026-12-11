"use client";

import type { Me } from "@xom/protocol";
import { Button, Icon, ProfilePhoto } from "@xom/ui";
import { X } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef } from "react";
import { usePhone } from "#src/hooks/use-media-query.ts";
import { REFUSAL_LABELS, SAVE_LABELS, saveState } from "#src/lib/collab/board-status.ts";
import type { BoardCanvasHandle } from "./board-canvas.tsx";
import styles from "./board-overlay.module.css";
import { BoardPages } from "./board-pages.tsx";
import { useAppTheme } from "./use-app-theme.ts";
import { useBoardPages } from "./use-board-pages.ts";
import { useBoardSession } from "./use-board-session.ts";
import { useBoardZone } from "./use-board-zone.ts";

const BoardCanvas = dynamic(() => import("./board-canvas.tsx"), { ssr: false });

function typing(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.tagName === "INPUT" || target.tagName === "TEXTAREA")
  );
}

export function BoardOverlay({
  me,
  spaceId,
  boardId,
  zoneName,
  onSidebarChange,
  onClose,
}: {
  me: Me;
  spaceId: string;
  boardId: string;
  zoneName: (zoneId: string) => string | undefined;
  onSidebarChange: (open: boolean) => void;
  onClose: () => void;
}) {
  const pageList = useBoardPages(spaceId, boardId);
  const { session, status, people } = useBoardSession(spaceId, pageList.current?.id ?? null);
  const theme = useAppTheme();
  const zoneId = useBoardZone(spaceId, boardId);
  const roomName = zoneId ? zoneName(zoneId) : undefined;
  const phone = usePhone();
  const overlayRef = useRef<HTMLElement>(null);
  const canvas = useRef<BoardCanvasHandle | null>(null);
  const viewOnly = status.readOnly || phone;
  const save = saveState(status);
  const user = useMemo(() => ({ userId: me.userId, name: me.displayName }), [me.userId, me.displayName]);
  const title = roomName ? `Bảng trắng · ${roomName}` : "Bảng trắng";

  useEffect(() => {
    overlayRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || typing(event.target) || canvas.current?.busy()) return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return (
    <section ref={overlayRef} tabIndex={-1} className={styles.overlay} role="dialog" aria-label={title}>
      <header className={styles.top}>
        <h2 className={styles.title}>{title}</h2>
        {pageList.loading ? null : (
          <BoardPages
            itemId={boardId}
            pages={pageList.pages}
            current={pageList.current}
            readOnly={viewOnly}
            actions={pageList}
          />
        )}
        <span className={styles.people}>
          {[user, ...people.filter((person) => person.userId !== me.userId)].map((person) => (
            <ProfilePhoto key={person.userId} userId={person.userId} name={person.name} size={24} />
          ))}
        </span>
        {viewOnly ? <span className={styles.badge}>Chỉ xem</span> : null}
        {status.refusal ? null : (
          <span className={styles.status} role="status">
            {save === "offline" ? "Ngoại tuyến" : SAVE_LABELS[save]}
          </span>
        )}
        <Button variant="icon" size="sm" aria-label="Đóng" shortcut="Esc" onClick={onClose}>
          <Icon icon={X} size={16} />
        </Button>
      </header>
      <div className={styles.body} data-view-only={viewOnly || undefined}>
        {status.refusal ? (
          <p className={styles.refusal} role="alert">
            {REFUSAL_LABELS[status.refusal]}
          </p>
        ) : !pageList.loading && !pageList.current ? (
          <p className={styles.refusal} role="status">
            Bảng này chưa có trang. Hãy tạo hoặc chọn một trang.
          </p>
        ) : session ? (
          <BoardCanvas
            key={session.name}
            spaceId={spaceId}
            boardId={boardId}
            session={session}
            user={user}
            viewOnly={viewOnly}
            onSidebarChange={onSidebarChange}
            theme={theme}
            handle={canvas}
          />
        ) : null}
      </div>
    </section>
  );
}
