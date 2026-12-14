"use client";

import type { Meetup, Space, Zone } from "@xom/protocol";
import { Button, EmptyState, Icon, Skeleton } from "@xom/ui";
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useMeetups } from "#src/hooks/use-meetups.ts";
import { api } from "#src/lib/api/endpoints.ts";
import {
  dayLabel,
  groupByDay,
  meetupStatus,
  repeatLabel,
  timeRange,
  weekLabel,
  weekRange,
} from "#src/lib/calendar/week.ts";
import styles from "./calendar-view.module.css";
import { MeetupDetail } from "./meetup-detail.tsx";
import { MeetupDialog } from "./meetup-dialog.tsx";

const SKELETON_KEYS = ["a", "b", "c"] as const;

export function CalendarView({
  spaceId,
  selfUserId,
  role,
  visible,
}: {
  spaceId: string;
  selfUserId: string;
  role: Space["myRole"];
  visible: boolean;
}) {
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [zones, setZones] = useState<Zone[]>([]);
  const [now, setNow] = useState(() => new Date());
  const range = useMemo(() => weekRange(now, weekOffset), [now, weekOffset]);
  const { meetups, loading, error, reload, replace, remove } = useMeetups(
    spaceId,
    range.from,
    range.to,
    visible,
  );

  useEffect(() => {
    if (!visible) return;
    setNow(new Date());
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, [visible]);

  useEffect(() => {
    let active = true;
    api
      .zones(spaceId)
      .then((result) => {
        if (active) setZones(result.items);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [spaceId]);

  const zoneName = (id: string | null) => zones.find((zone) => zone.zoneId === id)?.name;
  const selected = meetups.find((meetup) => meetup.meetupId === selectedId);
  const groups = groupByDay(meetups);
  const canCreate = role === "owner" || role === "admin" || role === "member";
  const manages = (meetup: Meetup) =>
    meetup.host.userId === selfUserId || role === "owner" || role === "admin";

  if (selected) {
    return (
      <div className={styles.view}>
        <MeetupDetail
          meetup={selected}
          zoneName={zoneName(selected.zoneId)}
          canManage={manages(selected)}
          onBack={() => setSelectedId(null)}
          onChange={replace}
          onCancelled={(id) => {
            remove(id);
            setSelectedId(null);
            void reload();
          }}
        />
      </div>
    );
  }

  return (
    <div className={styles.view}>
      <div className={styles.bar}>
        <div className={styles.week}>
          <Button
            variant="icon"
            size="sm"
            shape="pill"
            aria-label="Tuần trước"
            onClick={() => setWeekOffset((value) => value - 1)}
          >
            <Icon icon={ChevronLeft} size={16} />
          </Button>
          <span>
            {weekOffset === 0 ? "Tuần này" : "Tuần"} · {weekLabel(range.from, range.to)}
          </span>
          <Button
            variant="icon"
            size="sm"
            shape="pill"
            aria-label="Tuần sau"
            onClick={() => setWeekOffset((value) => value + 1)}
          >
            <Icon icon={ChevronRight} size={16} />
          </Button>
        </div>
        {canCreate ? (
          <Button size="sm" onClick={() => setCreating(true)}>
            <Icon icon={Plus} size={16} />
            Tạo sự kiện
          </Button>
        ) : null}
      </div>
      {error ? <p className={styles.error}>{error}</p> : null}
      <div className={styles.list} aria-busy={loading}>
        {loading
          ? SKELETON_KEYS.map((key) => <Skeleton key={key} variant="card" />)
          : groups.map((group) => (
              <section key={group.key}>
                <h3 className={styles.day}>{dayLabel(group.date, now)}</h3>
                {group.items.map((meetup) => {
                  const status = meetupStatus(meetup, now.getTime());
                  const place = zoneName(meetup.zoneId);
                  const repeat = repeatLabel(meetup.rrule);
                  return (
                    <button
                      key={meetup.meetupId}
                      type="button"
                      className={styles.event}
                      data-kind={meetup.kind}
                      data-status={status}
                      onClick={() => setSelectedId(meetup.meetupId)}
                    >
                      <span className={styles.stripe} aria-hidden="true" />
                      <span className={styles.text}>
                        <span className={styles.title}>{meetup.title}</span>
                        {status === "live" ? <span className={styles.live}>Đang diễn ra</span> : null}
                        <span className={styles.meta}>
                          {[timeRange(meetup), place, repeat, status === "cancelled" ? "Đã huỷ" : null]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </section>
            ))}
        {!loading && !error && groups.length === 0 ? (
          <EmptyState
            illustration={<Icon icon={CalendarDays} size={24} />}
            message="Chưa có sự kiện nào tuần này"
            {...(canCreate ? { action: { label: "Tạo sự kiện", onClick: () => setCreating(true) } } : {})}
          />
        ) : null}
      </div>
      <MeetupDialog
        spaceId={spaceId}
        zones={zones}
        open={creating}
        onOpenChange={setCreating}
        onCreated={(meetup) => {
          replace(meetup);
          void reload();
        }}
      />
    </div>
  );
}
