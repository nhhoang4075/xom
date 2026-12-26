"use client";

import type { Meetup, MeetupRsvp } from "@xom/protocol";
import { Button, Icon } from "@xom/ui";
import { Check, Link } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import { KIND_LABELS } from "#src/lib/calendar/labels.ts";
import { meetupHref } from "#src/lib/calendar/meetup-route.ts";
import { meetupStatus } from "#src/lib/calendar/week.ts";
import styles from "./calendar-view.module.css";
import { CancelMeetupButton } from "./cancel-meetup-button.tsx";
import { MeetupFacts } from "./meetup-facts.tsx";
import { MeetupReplies } from "./meetup-replies.tsx";
import { RsvpButtons } from "./rsvp-buttons.tsx";

export function MeetupDetail({
  meetup,
  rsvpRevision,
  zoneName,
  canManage,
  onChange,
  onCancelled,
  onGoTo,
  comments,
}: {
  meetup: Meetup;
  rsvpRevision: number;
  zoneName: string | undefined;
  canManage: boolean;
  onChange: (meetup: Meetup) => void;
  onCancelled: (meetupId: string) => void;
  onGoTo?: () => boolean;
  comments?: (composer: HTMLElement | null) => ReactNode;
}) {
  const [rsvps, setRsvps] = useState<MeetupRsvp[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [noPath, setNoPath] = useState(false);
  const [composer, setComposer] = useState<HTMLDivElement | null>(null);
  const status = meetupStatus(meetup, Date.now());
  const latestRequest = useRef(0);
  const latestRsvpRevision = useRef(rsvpRevision);
  latestRsvpRevision.current = rsvpRevision;
  const loadRsvps = useCallback(async () => {
    const id = ++latestRequest.current;
    const revision = rsvpRevision;
    try {
      const result = await api.listRsvps(meetup.meetupId);
      if (id === latestRequest.current && revision === latestRsvpRevision.current) setRsvps(result.items);
    } catch {
      return;
    }
  }, [meetup.meetupId, rsvpRevision]);

  useEffect(() => {
    void loadRsvps();
  }, [loadRsvps]);

  async function cancel() {
    setError(null);
    try {
      await api.cancelMeetup(meetup.meetupId);
      onCancelled(meetup.meetupId);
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
            <Button
              variant="icon"
              size="sm"
              aria-label={copied ? "Đã sao chép" : "Sao chép liên kết sự kiện"}
              title={copied ? "Đã sao chép" : "Sao chép liên kết sự kiện"}
              onClick={() => {
                if (!navigator.clipboard) {
                  setError("Không sao chép được liên kết.");
                  return;
                }
                void navigator.clipboard
                  .writeText(
                    new URL(meetupHref(meetup.spaceId, meetup.meetupId), window.location.origin).href,
                  )
                  .then(() => setCopied(true))
                  .catch(() => setError("Không sao chép được liên kết."));
              }}
            >
              <Icon icon={copied ? Check : Link} size={16} />
            </Button>
            {canManage && status !== "cancelled" && status !== "ended" ? (
              <CancelMeetupButton compact title={meetup.title} onConfirm={cancel} />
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
