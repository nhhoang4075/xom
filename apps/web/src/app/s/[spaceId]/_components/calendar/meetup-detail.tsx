"use client";

import type { Meetup, MeetupRsvp } from "@xom/protocol";
import { Pencil } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import { KIND_LABELS } from "#src/lib/calendar/labels.ts";
import type { MeetupEditScope } from "#src/lib/calendar/meetup-changes.ts";
import { meetupStatus } from "#src/lib/calendar/week.ts";
import styles from "./calendar-view.module.css";
import { CancelMeetupButton } from "./cancel-meetup-button.tsx";
import { CopyMeetupLinkButton } from "./copy-meetup-link-button.tsx";
import { MeetupAttendance } from "./meetup-attendance.tsx";
import { MeetupFacts } from "./meetup-facts.tsx";
import { MeetupMinutes } from "./meetup-minutes.tsx";
import { MeetupReplies } from "./meetup-replies.tsx";
import { MeetupScopeButton } from "./meetup-scope-button.tsx";
import { RsvpButtons } from "./rsvp-buttons.tsx";

export function MeetupDetail({
  meetup,
  timeZone,
  rsvpRevision,
  zoneName,
  canManage,
  onChange,
  onCancelled,
  onGoTo,
  onEdit,
  onOpenMinutes,
  recap,
  comments,
}: {
  meetup: Meetup;
  timeZone: string;
  rsvpRevision: number;
  zoneName: string | undefined;
  canManage: boolean;
  onChange: (meetup: Meetup) => void;
  onCancelled: (meetupId: string, scope: MeetupEditScope) => void;
  onGoTo?: () => boolean;
  onEdit?: (meetup: Meetup, scope: MeetupEditScope) => Promise<void>;
  onOpenMinutes: (noteId: string, title: string) => void;
  recap?: ReactNode;
  comments?: (composer: HTMLElement | null) => ReactNode;
}) {
  const [rsvps, setRsvps] = useState<MeetupRsvp[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [noPath, setNoPath] = useState(false);
  const [composer, setComposer] = useState<HTMLDivElement | null>(null);
  const status = meetupStatus(meetup, Date.now());
  const latestRequest = useRef(0);
  const loadRsvps = useCallback(async () => {
    const id = ++latestRequest.current;
    try {
      const result = await api.listRsvps(meetup.meetupId);
      if (id === latestRequest.current) setRsvps(result.items);
    } catch {
      return;
    }
  }, [meetup.meetupId]);

  useEffect(() => {
    void rsvpRevision;
    void loadRsvps();
  }, [loadRsvps, rsvpRevision]);

  async function edit(scope: MeetupEditScope) {
    setError(null);
    try {
      await onEdit?.(meetup, scope);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không mở được sự kiện để sửa.");
    }
  }

  async function cancel(scope: MeetupEditScope) {
    setError(null);
    try {
      await api.cancelMeetup(meetup.meetupId, scope === "occurrence" ? meetup.occurrence : undefined);
      onCancelled(meetup.meetupId, scope);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không huỷ được sự kiện.");
    }
  }

  return (
    <div className={styles.detailFrame}>
      <div className={styles.detail}>
        <div className={styles.detailHeader}>
          <div className={styles.titleRow}>
            <h3 className={styles.heading}>{meetup.title}</h3>
            <CopyMeetupLinkButton meetup={meetup} onError={setError} />
            {canManage && status !== "cancelled" && status !== "ended" ? (
              <>
                {onEdit ? (
                  <MeetupScopeButton
                    icon={Pencil}
                    action="Sửa"
                    repeating={meetup.rrule !== null}
                    onSelect={(scope) => void edit(scope)}
                  />
                ) : null}
                <CancelMeetupButton meetup={meetup} onConfirm={cancel} />
              </>
            ) : null}
          </div>
          <div className={styles.labels}>
            <span className={styles.kindChip} data-kind={meetup.kind}>
              {KIND_LABELS[meetup.kind]}
            </span>
            {status !== "upcoming" ? (
              <span className={styles.status} data-status={status}>
                {status === "live" ? "Đang diễn ra" : status === "ended" ? "Đã xong" : "Đã huỷ"}
              </span>
            ) : null}
          </div>
        </div>
        <MeetupFacts
          meetup={meetup}
          timeZone={timeZone}
          zoneName={zoneName}
          onGoTo={
            onGoTo && status !== "cancelled" && status !== "ended" ? () => setNoPath(!onGoTo()) : undefined
          }
        />
        {meetup.description ? <p className={styles.description}>{meetup.description}</p> : null}
        {status === "cancelled" ? null : (
          <div className={styles.detailSection}>
            <span className={styles.section}>Trả lời của bạn</span>
            <RsvpButtons
              meetup={meetup}
              onChange={(updated) => {
                onChange(updated);
                void loadRsvps();
              }}
            />
          </div>
        )}
        <MeetupReplies rsvps={rsvps} />
        <MeetupMinutes meetup={meetup} onOpen={(noteId) => onOpenMinutes(noteId, meetup.title)} />
        <MeetupAttendance meetup={meetup} />
        {recap}
        {comments ? (
          <div className={styles.detailSection}>
            <span className={styles.section}>Bình luận</span>
            {comments(composer)}
          </div>
        ) : null}
        {noPath ? <p className={styles.error}>Không tìm được đường tới phòng này.</p> : null}
        {error ? <p className={styles.error}>{error}</p> : null}
      </div>
      <div ref={setComposer} className={styles.composer} />
    </div>
  );
}
