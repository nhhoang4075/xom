"use client";

import type { Meetup, MeetupRsvp } from "@xom/protocol";
import { Button, Icon } from "@xom/ui";
import { ArrowLeft, Clock, MapPin, Repeat, UserRound } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";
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
  zoneName,
  canManage,
  onBack,
  onChange,
  onCancelled,
}: {
  meetup: Meetup;
  zoneName: string | undefined;
  canManage: boolean;
  onBack: () => void;
  onChange: (meetup: Meetup) => void;
  onCancelled: (meetupId: string) => void;
}) {
  const [rsvps, setRsvps] = useState<MeetupRsvp[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const status = meetupStatus(meetup, Date.now());
  const repeat = repeatLabel(meetup.rrule);
  const when = new Date(meetup.startsAt).toLocaleDateString("vi-VN", {
    weekday: "long",
    day: "numeric",
    month: "numeric",
  });

  const loadRsvps = useCallback(async () => {
    try {
      setRsvps((await api.listRsvps(meetup.meetupId)).items);
    } catch {
      setRsvps([]);
    }
  }, [meetup.meetupId]);

  useEffect(() => {
    void loadRsvps();
  }, [loadRsvps]);

  async function cancel() {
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
      <div>
        <Button variant="ghost" size="sm" onClick={onBack}>
          <Icon icon={ArrowLeft} size={16} />
          Lịch
        </Button>
      </div>
      <h3 className={styles.heading}>{meetup.title}</h3>
      {status === "live" ? <span className={styles.live}>Đang diễn ra</span> : null}
      {status === "cancelled" ? <span className={styles.meta}>Đã huỷ</span> : null}
      {status === "ended" ? <span className={styles.meta}>Đã xong</span> : null}
      <ul className={styles.facts}>
        <li className={styles.fact}>
          <Icon icon={Clock} size={16} />
          {when} · {timeRange(meetup)} · {KIND_LABELS[meetup.kind]}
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
            {zoneName}
          </li>
        ) : null}
        <li className={styles.fact}>
          <Icon icon={UserRound} size={16} />
          Chủ trì: {meetup.host.displayName}
        </li>
      </ul>
      {meetup.description ? <p className={styles.description}>{meetup.description}</p> : null}
      {status === "cancelled" ? null : (
        <>
          <span className={styles.section}>Trả lời của bạn</span>
          <RsvpButtons
            meetup={meetup}
            onChange={(updated) => {
              onChange(updated);
              void loadRsvps();
            }}
          />
        </>
      )}
      {rsvps.length > 0 ? (
        <>
          <span className={styles.section}>Người đã trả lời</span>
          <ul className={styles.people}>
            {rsvps.map((rsvp) => (
              <li key={rsvp.user.userId} className={styles.person}>
                {rsvp.user.displayName} · {ANSWER_LABELS[rsvp.answer]}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {error ? <p className={styles.error}>{error}</p> : null}
      {canManage && status !== "cancelled" && status !== "ended" ? (
        <div className={styles.actions}>
          <Button variant="secondary" size="sm" loading={cancelling} onClick={() => void cancel()}>
            Huỷ sự kiện
          </Button>
        </div>
      ) : null}
    </div>
  );
}
