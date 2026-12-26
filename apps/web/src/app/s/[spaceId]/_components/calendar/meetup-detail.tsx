"use client";

import type { Meetup, MeetupRsvp } from "@xom/protocol";
import { Button, Icon } from "@xom/ui";
import { Check, Clock, Link, MapPin, Repeat, UserRound } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { useDelayedLoading } from "#src/hooks/use-delayed-loading.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { meetupHref } from "#src/lib/calendar/meetup-route.ts";
import { meetupStatus, repeatLabel, timeRange } from "#src/lib/calendar/week.ts";
import styles from "./calendar-view.module.css";
import { RsvpButtons } from "./rsvp-buttons.tsx";

const KIND_LABELS: Record<Meetup["kind"], string> = {
  meeting: "Cuộc họp",
  work: "Làm việc",
  fun: "Giải trí",
  other: "Khác",
};

const ANSWER_LABELS: Record<MeetupRsvp["answer"], string> = {
  yes: "Tham gia",
  maybe: "Có thể",
  no: "Không",
};

export function MeetupDetail({
  meetup,
  rsvpRevision,
  zoneName,
  canManage,
  onChange,
  onCancelled,
  onGoTo,
}: {
  meetup: Meetup;
  rsvpRevision: number;
  zoneName: string | undefined;
  canManage: boolean;
  onChange: (meetup: Meetup) => void;
  onCancelled: (meetupId: string) => void;
  onGoTo?: () => boolean;
}) {
  const [rsvps, setRsvps] = useState<MeetupRsvp[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [noPath, setNoPath] = useState(false);
  const showLoading = useDelayedLoading(cancelling);
  const status = meetupStatus(meetup, Date.now());
  const repeat = repeatLabel(meetup.rrule);
  const when = new Date(meetup.startsAt).toLocaleDateString("vi-VN", {
    weekday: "long",
    day: "numeric",
    month: "numeric",
  });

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
    if (cancelling) return;
    setCancelling(true);
    setError(null);
    try {
      await api.cancelMeetup(meetup.meetupId);
      onCancelled(meetup.meetupId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không huỷ được sự kiện.");
      setCancelling(false);
    }
  }

  return (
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
                .writeText(new URL(meetupHref(meetup.spaceId, meetup.meetupId), window.location.origin).href)
                .then(() => setCopied(true))
                .catch(() => setError("Không sao chép được liên kết."));
            }}
          >
            <Icon icon={copied ? Check : Link} size={16} />
          </Button>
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
      <ul className={styles.facts}>
        <li className={styles.fact}>
          <Icon icon={Clock} size={16} />
          {when} · {timeRange(meetup)}
        </li>
        {repeat ? (
          <li className={styles.fact}>
            <Icon icon={Repeat} size={16} />
            {repeat}
          </li>
        ) : null}
        {zoneName ? (
          <li className={styles.fact}>
            <Icon icon={MapPin} size={16} />
            <span className={styles.zoneName}>{zoneName}</span>
            {onGoTo && status !== "cancelled" && status !== "ended" ? (
              <Button variant="secondary" size="sm" onClick={() => setNoPath(!onGoTo())}>
                Đi tới
              </Button>
            ) : null}
          </li>
        ) : null}
        <li className={styles.fact}>
          <Icon icon={UserRound} size={16} />
          Chủ trì: {meetup.host.displayName}
        </li>
      </ul>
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
      {rsvps.length > 0 ? (
        <div className={styles.detailSection}>
          <span className={styles.section}>Người đã trả lời · {rsvps.length}</span>
          <ul className={styles.people}>
            {rsvps.map((rsvp) => (
              <li key={rsvp.user.userId} className={styles.person}>
                <Avatar
                  userId={rsvp.user.userId}
                  photoKey={rsvp.user.photoKey}
                  displayName={rsvp.user.displayName}
                  size={24}
                />
                <span className={styles.personName}>{rsvp.user.displayName}</span>
                <span className={styles.reply} data-answer={rsvp.answer}>
                  {ANSWER_LABELS[rsvp.answer]}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {noPath ? <p className={styles.error}>Không tìm được đường tới phòng này.</p> : null}
      {error ? <p className={styles.error}>{error}</p> : null}
      {canManage && status !== "cancelled" && status !== "ended" ? (
        <div className={styles.actions}>
          <Button
            variant="ghost"
            size="sm"
            loading={showLoading}
            aria-disabled={cancelling}
            onClick={() => void cancel()}
          >
            Huỷ sự kiện
          </Button>
        </div>
      ) : null}
    </div>
  );
}
