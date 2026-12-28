"use client";

import type { Me, Meetup, MeetupRsvpCounts, Space } from "@xom/protocol";
import { Button, EmptyState, Icon, SegmentedControl, Skeleton } from "@xom/ui";
import { CalendarDays, ChevronLeft, ChevronRight, Link2, Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { CommentThread } from "#src/components/comment-thread.tsx";
import { useLinkedMeetup } from "#src/hooks/use-linked-meetup.ts";
import { useMeetups } from "#src/hooks/use-meetups.ts";
import { api } from "#src/lib/api/endpoints.ts";
import type { MeetupEditScope } from "#src/lib/calendar/meetup-changes.ts";
import { seriesToEdit } from "#src/lib/calendar/series-edit.ts";
import {
  addDays,
  dayLabel,
  groupByDay,
  meetupStatus,
  monthLabel,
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
import { CalendarFeedDialog } from "./calendar-feed-dialog.tsx";
import styles from "./calendar-view.module.css";
import { MeetupDetail } from "./meetup-detail.tsx";
import { MeetupDialog, type MeetupEdit } from "./meetup-dialog.tsx";
import { MeetupRecap } from "./meetup-recap.tsx";
import { MonthGrid } from "./month-grid.tsx";

const SERIES_LOOKAHEAD_MS = 100 * 24 * 60 * 60 * 1000;
const SKELETON_KEYS = ["a", "b", "c"] as const;

export function CalendarView({
  spaceId,
  timeZone,
  model,
  role,
  visible,
  selectedId,
  setSelectedId,
  linkedMeetupId,
  linkedOccurrence,
  me,
  rsvpUpdates,
  meetupRevision,
  onGoTo,
  onOpenMinutes,
}: {
  spaceId: string;
  timeZone: string;
  model: WorldModel;
  role: Space["myRole"];
  visible: boolean;
  selectedId: string | null;
  linkedMeetupId: string | null;
  linkedOccurrence: string | null;
  me: Me;
  setSelectedId: (id: string | null) => void;
  rsvpUpdates: ReadonlyMap<string, { counts: MeetupRsvpCounts; revision: number }>;
  meetupRevision: number;
  onGoTo: (zoneId: string) => boolean;
  onOpenMinutes: (noteId: string, title: string) => void;
}) {
  const [mode, setMode] = useState<"week" | "month">("week");
  const [cursor, setCursor] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [selectedOccurrence, setSelectedOccurrence] = useState<string | null>(null);
  const [editing, setEditing] = useState<MeetupEdit | null>(null);
  const [feedOpen, setFeedOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const today = zonedParts(now.getTime(), timeZone).date;
  const date = cursor ?? today;
  const monthly = mode === "month";
  const range = useMemo(
    () => (monthly ? monthRange(date, timeZone) : weekRange(date, timeZone)),
    [date, monthly, timeZone],
  );

  function navigate(delta: number) {
    setCursor(monthly ? shiftMonth(date, delta) : addDays(date, delta * 7));
  }

  const {
    meetups: fetched,
    loading,
    error,
    reload,
    replace,
    remove,
  } = useMeetups(spaceId, range.from, range.to, visible, meetupRevision);

  const meetups = fetched.map((meetup) => {
    const update = rsvpUpdates.get(meetup.meetupId);
    return update ? { ...meetup, rsvpCounts: update.counts } : meetup;
  });

  useEffect(() => {
    if (!visible) return;
    setNow(new Date());
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, [visible]);

  const isLinked = linkedMeetupId !== null && selectedId === linkedMeetupId;
  const linked = useLinkedMeetup(
    spaceId,
    linkedMeetupId,
    linkedOccurrence,
    me.userId,
    meetupRevision,
    visible && isLinked,
  );
  const zoneName = (id: string | null) => (id ? model.zones.get(id)?.name : undefined);
  const occurrences = meetups.filter((meetup) => meetup.meetupId === selectedId);
  const selected = isLinked
    ? linked.meetup
    : (occurrences.find((meetup) => occurrenceKey(meetup) === selectedOccurrence) ?? occurrences[0]);
  const linkedCounts = selected && isLinked ? rsvpUpdates.get(selected.meetupId)?.counts : undefined;
  const days = groupByDay(meetups, timeZone);
  const groups = monthly ? days.filter((group) => group.key === date) : days;
  const canCreate = role === "owner" || role === "admin" || role === "member";
  const manages = (meetup: Meetup) =>
    meetup.host.userId === model.selfUserId || role === "owner" || role === "admin";

  async function openEditor(meetup: Meetup, scope: MeetupEditScope) {
    if (scope === "occurrence" || meetup.rrule === null) return setEditing({ meetup, scope });
    const now = Date.now();
    const [first, { items }] = await Promise.all([
      api.getMeetup(meetup.meetupId),
      api.listMeetups(
        spaceId,
        new Date(now).toISOString(),
        new Date(now + SERIES_LOOKAHEAD_MS).toISOString(),
      ),
    ]);
    setEditing({ meetup: seriesToEdit(first, items, now), scope });
  }

  const editor = editing ? (
    <MeetupDialog
      key={`${occurrenceKey(editing.meetup)}:${editing.scope}`}
      initialDate={editing.meetup.occurrence}
      spaceId={spaceId}
      timeZone={
        editing.scope === "occurrence" || editing.meetup.rrule === null ? timeZone : editing.meetup.timezone
      }
      edit={editing}
      model={model}
      open
      onOpenChange={(open) => {
        if (!open) setEditing(null);
      }}
      onSaved={(meetup) => {
        if (editing.scope === "occurrence" || meetup.rrule === null) {
          setCursor(zonedParts(Date.parse(meetup.startsAt), timeZone).date);
        }
        if (isLinked) {
          if (linkedOccurrence !== null && meetup.rrule === null) setSelectedId(meetup.meetupId);
          else linked.reload();
        }
        void reload();
      }}
    />
  ) : null;

  if (isLinked && (linked.loading || linked.unavailable)) {
    return (
      <div className={styles.view}>
        {linked.loading ? <Skeleton variant="card" /> : <p role="status">Không mở được sự kiện này</p>}
        {editor}
      </div>
    );
  }

  if (selected) {
    return (
      <div className={styles.view}>
        <MeetupDetail
          key={occurrenceKey(selected)}
          meetup={linkedCounts ? { ...selected, rsvpCounts: linkedCounts } : selected}
          timeZone={timeZone}
          rsvpRevision={rsvpUpdates.get(selected.meetupId)?.revision ?? 0}
          zoneName={zoneName(selected.zoneId)}
          canManage={manages(selected)}
          recap={<MeetupRecap meetup={selected} me={me} />}
          comments={(composer) => (
            <CommentThread
              composerTarget={composer}
              targetKind="meetup"
              targetId={selected.meetupId}
              me={me}
              oldestFirst
              readOnly={role === null || role === "guest"}
            />
          )}
          onChange={(updated) => {
            replace(updated);
            if (isLinked) linked.replace(updated);
          }}
          {...(selected.zoneId ? { onGoTo: () => onGoTo(selected.zoneId as string) } : {})}
          onCancelled={(id, scope) => {
            if (scope === "series") remove(id);
            if (isLinked) linked.reload();
            else setSelectedId(null);
            void reload();
          }}
          onEdit={openEditor}
          onOpenMinutes={onOpenMinutes}
        />
        {editor}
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
          <span className={styles.range}>{monthly ? monthLabel(date) : weekLabel(date)}</span>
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
            today={today}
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
                <h3 className={styles.day}>{dayLabel(group.key, today)}</h3>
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
                          {[timeRange(meetup, timeZone), place, repeat].filter(Boolean).join(" · ")}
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
              <h3 className={styles.day}>{dayLabel(date, today)}</h3>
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
      {editor}
      <div className={styles.bar}>
        <Button variant="ghost" size="sm" onClick={() => setFeedOpen(true)}>
          <Icon icon={Link2} size={16} />
          Thêm vào lịch
        </Button>
      </div>
      <CalendarFeedDialog open={feedOpen} onOpenChange={setFeedOpen} />
      <MeetupDialog
        key={`${date}:${timeZone}`}
        initialDate={date}
        spaceId={spaceId}
        timeZone={timeZone}
        model={model}
        open={creating}
        onOpenChange={setCreating}
        onSaved={(meetup) => {
          const start = new Date(meetup.startsAt);
          setCursor(zonedParts(start.getTime(), timeZone).date);
          if (start >= range.from && start < range.to) {
            void reload();
          }
        }}
      />
    </div>
  );
}
