"use client";

import { boardDocName } from "@xom/core/rules/collab-doc-name";
import type { Me } from "@xom/protocol";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef } from "react";
import { CollabPresence } from "#src/app/s/[spaceId]/_components/hud/collab-presence.tsx";
import { OverlayCard } from "#src/app/s/[spaceId]/_components/hud/overlay-card.tsx";
import { useCollabSession } from "#src/hooks/use-collab-session.ts";
import { usePhone } from "#src/hooks/use-media-query.ts";
import { REFUSAL_LABELS } from "#src/lib/collab/collab-status.ts";
import type { BoardCanvasHandle } from "./board-canvas.tsx";
import styles from "./board-overlay.module.css";
import { BoardPages } from "./board-pages.tsx";
import { useAppTheme } from "./use-app-theme.ts";
import { useBoardPages } from "./use-board-pages.ts";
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
  const pageId = pageList.current?.id;
  const { session, status, people } = useCollabSession(pageId ? boardDocName(spaceId, pageId) : null);
  const theme = useAppTheme();
  const zoneId = useBoardZone(spaceId, boardId);
  const roomName = zoneId ? zoneName(zoneId) : undefined;
  const phone = usePhone();
  const canvas = useRef<BoardCanvasHandle | null>(null);
  const viewOnly = status.readOnly || phone;
  const user = useMemo(() => ({ userId: me.userId, name: me.displayName }), [me.userId, me.displayName]);
  const title = roomName ? `Bảng trắng · ${roomName}` : "Bảng trắng";

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || typing(event.target) || canvas.current?.busy()) return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return (
    <OverlayCard
      label={title}
      title={title}
      onClose={onClose}
      actions={
        <>
          <CollabPresence user={user} people={people} status={status} viewOnly={viewOnly} />
          {pageList.loading ? null : (
            <BoardPages
              itemId={boardId}
              pages={pageList.pages}
              current={pageList.current}
              readOnly={viewOnly}
              actions={pageList}
            />
          )}
        </>
      }
    >
      <div className={styles.body} data-view-only={viewOnly || undefined}>
        {status.refusal ? (
          <p className={styles.refusal} role="alert">
            {REFUSAL_LABELS.board[status.refusal]}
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
    </OverlayCard>
  );
}
