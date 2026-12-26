"use client";

import type { Meetup, MeetupRsvp } from "@xom/protocol";
import { Button, Icon } from "@xom/ui";
import { Clock, MapPin, Repeat, UserRound } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { useDelayedLoading } from "#src/hooks/use-delayed-loading.ts";
import { api } from "#src/lib/api/endpoints.ts";
import type { MeetupEditScope } from "#src/lib/calendar/meetup-changes.ts";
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
  onEdit,
}: {
  meetup: Meetup;
  rsvpRevision: number;
  zoneName: string | undefined;
  canManage: boolean;
  onChange: (meetup: Meetup) => void;
  onCancelled: (meetupId: string, scope: MeetupEditScope) => void;
  onGoTo?: () => boolean;
  onEdit?: (meetup: Meetup, scope: MeetupEditScope) => Promise<void>;
}) {
  const [rsvps, setRsvps] = useState<MeetupRsvp[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<MeetupEditScope | null>(null);
  const [noPath, setNoPath] = useState(false);
  const showLoading = useDelayedLoading(cancelling !== null);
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

  const repeating = meetup.rrule !== null;
  const scopes: readonly MeetupEditScope[] = repeating ? ["occurrence", "series"] : ["series"];
  const target = (scope: MeetupEditScope) =>
    scope === "occurrence" ? "lần này" : repeating ? "cả chuỗi" : "sự kiện";

  async function edit(scope: MeetupEditScope) {
    if (cancelling) return;
    setError(null);
    try {
      await onEdit?.(meetup, scope);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không mở được sự kiện để sửa.");
    }
  }

  async function cancel(scope: MeetupEditScope) {
    if (cancelling) return;
    setCancelling(scope);
    setError(null);
    try {
      await api.cancelMeetup(meetup.meetupId, scope === "occurrence" ? meetup.occurrence : undefined);
      onCancelled(meetup.meetupId, scope);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không huỷ được sự kiện.");
      setCancelling(null);
    }
  }

  return (
    <div className={styles.detail}>
      <div className={styles.detailHeader}>
        <h3 className={styles.heading}>{meetup.title}</h3>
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
          {onEdit
            ? scopes.map((scope) => (
                <Button
                  key={`edit-${scope}`}
                  variant="secondary"
                  size="sm"
                  aria-disabled={cancelling !== null}
                  onClick={() => void edit(scope)}
                >
                  Sửa {target(scope)}
                </Button>
              ))
            : null}
          {scopes.map((scope) => (
            <Button
              key={`cancel-${scope}`}
              variant="secondary"
              size="sm"
              loading={showLoading && cancelling === scope}
              aria-disabled={cancelling !== null}
              onClick={() => void cancel(scope)}
            >
              Huỷ {target(scope)}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
