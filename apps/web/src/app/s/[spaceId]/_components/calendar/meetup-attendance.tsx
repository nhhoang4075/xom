"use client";

import type { MeetupAttendance as Attendee, Meetup } from "@xom/protocol";
import { Button } from "@xom/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { meetupStatus } from "#src/lib/calendar/week.ts";
import styles from "./calendar-view.module.css";

const REFETCH_MS = 30_000;
const RECORDING_WINDOW_MS = 5 * 60_000;

export function MeetupAttendance({ meetup }: { meetup: Meetup }) {
  const [items, setItems] = useState<Attendee[] | null>(null);
  const [failed, setFailed] = useState(false);
  const latestRequest = useRef(0);
  const ended = meetupStatus(meetup, Date.now()) === "ended";
  const counted = meetup.reserveZone && meetup.zoneId !== null;
  const occurrence = meetup.rrule === null ? undefined : meetup.occurrence;

  const load = useCallback(async () => {
    const id = ++latestRequest.current;
    setItems(null);
    setFailed(false);
    if (!ended || !counted) return;
    try {
      const result = await api.listAttendance(meetup.meetupId, occurrence);
      if (id === latestRequest.current) setItems(result.items);
    } catch {
      if (id === latestRequest.current) setFailed(true);
    }
  }, [meetup.meetupId, occurrence, ended, counted]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (items?.length !== 0 || Date.now() - Date.parse(meetup.endsAt) > RECORDING_WINDOW_MS) return;
    const id = latestRequest.current;
    const timer = setTimeout(async () => {
      const result = await api.listAttendance(meetup.meetupId, occurrence).catch(() => ({ items: [] }));
      if (id === latestRequest.current) setItems(result.items);
    }, REFETCH_MS);
    return () => clearTimeout(timer);
  }, [items, meetup.meetupId, meetup.endsAt, occurrence]);

  if (!ended) return null;

  return (
    <div className={styles.detailSection}>
      <span className={styles.section}>Người tham dự{items?.length ? ` · ${items.length}` : ""}</span>
      {!counted ? <span className={styles.meta}>Sự kiện không giữ phòng nên không tính tham dự.</span> : null}
      {failed ? (
        <div className={styles.titleRow}>
          <p className={styles.error}>Không tải được danh sách tham dự.</p>
          <Button size="sm" onClick={() => void load()}>
            Thử lại
          </Button>
        </div>
      ) : null}
      {items?.length === 0 ? <span className={styles.meta}>Chưa ghi nhận ai tham dự.</span> : null}
      {items?.length ? (
        <ul className={styles.people}>
          {items.map((attendee) => (
            <li key={attendee.user.userId} className={styles.person}>
              <Avatar
                userId={attendee.user.userId}
                photoKey={attendee.user.photoKey}
                displayName={attendee.user.displayName}
                size={24}
              />
              <span className={styles.personName}>{attendee.user.displayName}</span>
              <span className={styles.meta}>{attendee.minutes} phút</span>
              {attendee.onTime ? (
                <span className={styles.reply} data-answer="yes">
                  Đúng giờ
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
