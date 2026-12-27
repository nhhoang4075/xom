"use client";

import { noteDocName } from "@xom/core/rules/collab-doc-name";
import type { Me } from "@xom/protocol";
import { Skeleton } from "@xom/ui";
import dynamic from "next/dynamic";
import { useEffect, useMemo } from "react";
import { CollabPresence } from "#src/app/s/[spaceId]/_components/hud/collab-presence.tsx";
import { OverlayCard } from "#src/app/s/[spaceId]/_components/hud/overlay-card.tsx";
import { useCollabSession } from "#src/hooks/use-collab-session.ts";
import { usePhone } from "#src/hooks/use-media-query.ts";
import { REFUSAL_LABELS } from "#src/lib/collab/collab-status.ts";
import styles from "./note-overlay.module.css";

const NoteEditor = dynamic(() => import("./note-editor.tsx"), { ssr: false });

export function NoteOverlay({
  me,
  spaceId,
  spaceItemId,
  roomName,
  onClose,
}: {
  me: Me;
  spaceId: string;
  spaceItemId: string;
  roomName: string | undefined;
  onClose: () => void;
}) {
  const { session, status, people } = useCollabSession(noteDocName(spaceId, spaceItemId));
  const phone = usePhone();
  const viewOnly = status.readOnly || phone;
  const user = useMemo(() => ({ userId: me.userId, name: me.displayName }), [me.userId, me.displayName]);
  const title = roomName ? `Ghi chú · ${roomName}` : "Ghi chú";

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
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
      actions={<CollabPresence user={user} people={people} status={status} viewOnly={viewOnly} />}
    >
      {status.refusal ? (
        <p className={styles.refusal} role="alert">
          {REFUSAL_LABELS.note[status.refusal]}
        </p>
      ) : session && status.everSynced ? (
        <NoteEditor key={session.name} session={session} user={user} viewOnly={viewOnly} />
      ) : (
        <div className={styles.loading} aria-hidden="true">
          <div className={styles.sheet}>
            <Skeleton className={styles.heading} />
            <Skeleton />
            <Skeleton />
            <Skeleton className={styles.short} />
          </div>
        </div>
      )}
    </OverlayCard>
  );
}
