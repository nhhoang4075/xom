"use client";

import type { Meetup, MeetupRsvpCounts, Space } from "@xom/protocol";
import { Button, EmptyState, Icon, SegmentedControl, Skeleton } from "@xom/ui";
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useMeetups } from "#src/hooks/use-meetups.ts";
import { api } from "#src/lib/api/endpoints.ts";
import type { MeetupEditScope } from "#src/lib/calendar/meetup-changes.ts";
import {
  dayKey,
  dayLabel,
  groupByDay,
  meetupStatus,
  monthRange,
  occurrenceKey,
  repeatLabel,
  shiftMonth,
  timeRange,
  weekLabel,
  weekRange,
} from "#src/lib/calendar/week.ts";
import { zonedParts } from "#src/lib/calendar/zoned-time.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
import styles from "./calendar-view.module.css";
import { MeetupDetail } from "./meetup-detail.tsx";
import { MeetupDialog, type MeetupEdit } from "./meetup-dialog.tsx";
import { MonthGrid } from "./month-grid.tsx";

const SKELETON_KEYS = ["a", "b", "c"] as const;

export function CalendarView({
  spaceId,
  timeZone,
  model,
  role,
  visible,
  selectedId,
  setSelectedId,
  rsvpUpdates,
  meetupRevision,
  onGoTo,
}: {
  spaceId: string;
  timeZone: string;
  model: WorldModel;
  role: Space["myRole"];
  visible: boolean;
  selectedId: string | null;
  setSelectedId: (id: string | null) => void;
  rsvpUpdates: ReadonlyMap<string, { counts: MeetupRsvpCounts; revision: number }>;
  meetupRevision: number;
  onGoTo: (zoneId: string) => boolean;
}) {
  const [mode, setMode] = useState<"week" | "month">("week");
  const [cursor, setCursor] = useState<Date | null>(null);
  const [creating, setCreating] = useState(false);
  const [selectedOccurrence, setSelectedOccurrence] = useState<string | null>(null);
  const [editing, setEditing] = useState<MeetupEdit | null>(null);
  const [now, setNow] = useState(() => new Date());
  const date = cursor ?? now;
  const monthly = mode === "month";
  const range = useMemo(() => (monthly ? monthRange(date) : weekRange(date)), [date, monthly]);

  function navigate(delta: number) {
    setCursor(
      monthly
        ? shiftMonth(date, delta)
        : new Date(date.getFullYear(), date.getMonth(), date.getDate() + delta * 7),
    );
  }

  const { meetups, loading, error, reload, replace, remove } = useMeetups(
    spaceId,
    range.from,
    range.to,
    visible,
  );

  useEffect(() => {
    if (visible && meetupRevision > 0) void reload();
  }, [meetupRevision, visible, reload]);

  useEffect(() => {
    for (const meetup of meetups) {
      const update = rsvpUpdates.get(meetup.meetupId);
      if (!update) continue;
      const counts = meetup.rsvpCounts;
      if (
        counts.yes !== update.counts.yes ||
        counts.maybe !== update.counts.maybe ||
        counts.no !== update.counts.no
      ) {
        replace({ ...meetup, rsvpCounts: update.counts });
      }
    }
  }, [meetups, replace, rsvpUpdates]);

  useEffect(() => {
    if (!visible) return;
    setNow(new Date());
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, [visible]);

  const zoneName = (id: string | null) => (id ? model.zones.get(id)?.name : undefined);
  const occurrences = meetups.filter((meetup) => meetup.meetupId === selectedId);
  const selected =
    occurrences.find((meetup) => occurrenceKey(meetup) === selectedOccurrence) ?? occurrences[0];
  const days = groupByDay(meetups);
  const groups = monthly ? days.filter((group) => group.key === dayKey(date)) : days;
  const createDate = cursor ? dayKey(cursor) : zonedParts(now.getTime(), timeZone).date;
  const canCreate = role === "owner" || role === "admin" || role === "member";
  const manages = (meetup: Meetup) =>
    meetup.host.userId === model.selfUserId || role === "owner" || role === "admin";

  async function openEditor(meetup: Meetup, scope: MeetupEditScope) {
    const wholeSeries = scope === "series" && meetup.rrule !== null;
    setEditing({ meetup: wholeSeries ? await api.getMeetup(meetup.meetupId) : meetup, scope });
  }

  if (selected) {
    return (
      <div className={styles.view}>
        <MeetupDetail
          meetup={selected}
          rsvpRevision={rsvpUpdates.get(selected.meetupId)?.revision ?? 0}
          zoneName={zoneName(selected.zoneId)}
          canManage={manages(selected)}
          onChange={replace}
          {...(selected.zoneId ? { onGoTo: () => onGoTo(selected.zoneId as string) } : {})}
          onCancelled={(id, scope) => {
            if (scope === "series") remove(id);
            setSelectedId(null);
            void reload();
          }}
          onEdit={openEditor}
        />
        {editing ? (
          <MeetupDialog
            key={`${occurrenceKey(editing.meetup)}:${editing.scope}`}
            initialDate={editing.meetup.occurrence}
            spaceId={spaceId}
            timeZone={editing.meetup.rrule === null ? timeZone : editing.meetup.timezone}
            edit={editing}
            model={model}
            open
            onOpenChange={(open) => {
              if (!open) setEditing(null);
            }}
            onSaved={(meetup) => {
              if (editing.scope === "occurrence" || meetup.rrule === null) {
                setCursor(new Date(meetup.startsAt));
              }
              void reload();
            }}
          />
        ) : null}
      </div>
    );
  }

  return (
    <div className={styles.view}>
      <div className={styles.bar}>
        <SegmentedControl
          label="Chế độ xem lịch"
          value={mode}
          onValueChange={setMode}
          options={[
            { value: "week", label: "Tuần" },
            { value: "month", label: "Tháng" },
          ]}
        />
        {canCreate ? (
          <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
            <Icon icon={Plus} size={16} />
            Tạo sự kiện
          </Button>
        ) : null}
      </div>
      <div className={styles.bar}>
        <div className={styles.week}>
          <Button
            variant="icon"
            size="sm"
            shape="pill"
            aria-label={monthly ? "Tháng trước" : "Tuần trước"}
            onClick={() => navigate(-1)}
          >
            <Icon icon={ChevronLeft} size={16} />
          </Button>
          <span className={styles.range}>
            {monthly ? `Tháng ${date.getMonth() + 1}/${date.getFullYear()}` : weekLabel(range.from, range.to)}
          </span>
          <Button
            variant="icon"
            size="sm"
            shape="pill"
            aria-label={monthly ? "Tháng sau" : "Tuần sau"}
            onClick={() => navigate(1)}
          >
            <Icon icon={ChevronRight} size={16} />
          </Button>
        </div>
        <Button variant="ghost" size="sm" onClick={() => setCursor(null)}>
          Hôm nay
        </Button>
      </div>
      {error ? <p className={styles.error}>{error}</p> : null}
      <div className={styles.list} aria-busy={loading}>
        {monthly ? (
          <MonthGrid
            selected={date}
            today={now}
            eventDays={new Set(days.map((day) => day.key))}
            onSelect={setCursor}
          />
        ) : null}
        {loading && groups.length === 0
          ? SKELETON_KEYS.map((key) => (
              <Skeleton
                key={`${spaceId}-${range.from.getTime()}-${range.to.getTime()}-${key}`}
                variant="card"
              />
            ))
          : groups.map((group) => (
              <section key={group.key} className={styles.group}>
                <h3 className={styles.day}>{dayLabel(group.date, now)}</h3>
                {group.items.map((meetup) => {
                  const status = meetupStatus(meetup, now.getTime());
                  const place = zoneName(meetup.zoneId);
                  const repeat = repeatLabel(meetup.rrule);
                  return (
                    <button
                      key={occurrenceKey(meetup)}
                      type="button"
                      className={styles.event}
                      data-kind={meetup.kind}
                      data-status={status}
                      onClick={() => {
                        setSelectedOccurrence(occurrenceKey(meetup));
                        setSelectedId(meetup.meetupId);
                      }}
                    >
                      <span className={styles.stripe} aria-hidden="true" />
                      <span className={styles.text}>
                        <span className={styles.title}>{meetup.title}</span>
                        {status !== "upcoming" ? (
                          <span className={styles.status} data-status={status}>
                            {status === "live" ? "Đang diễn ra" : status === "ended" ? "Đã xong" : "Đã huỷ"}
                          </span>
                        ) : null}
                        <span className={styles.meta}>
                          {[timeRange(meetup), place, repeat].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </section>
            ))}
        {!loading && !error && groups.length === 0 ? (
          monthly ? (
            <section className={styles.group}>
              <h3 className={styles.day}>{dayLabel(date, now)}</h3>
              <span className={styles.meta}>Chưa có sự kiện nào trong ngày.</span>
            </section>
          ) : (
            <EmptyState
              illustration={<Icon icon={CalendarDays} size={24} />}
              message="Chưa có sự kiện nào tuần này"
            />
          )
        ) : null}
      </div>
      <MeetupDialog
        key={`${createDate}:${timeZone}`}
        initialDate={createDate}
        spaceId={spaceId}
        timeZone={timeZone}
        model={model}
        open={creating}
        onOpenChange={setCreating}
        onSaved={(meetup) => {
          const start = new Date(meetup.startsAt);
          setCursor(start);
          if (start >= range.from && start < range.to) {
            void reload();
          }
        }}
      />
    </div>
  );
}
