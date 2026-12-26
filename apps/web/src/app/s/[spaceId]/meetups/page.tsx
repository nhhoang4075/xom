"use client";

import { meetupStatus } from "@xom/core/rules";
import type { Meetup, Space, Zone } from "@xom/protocol";
import { Badge, Button, Card, CardTray, EmptyState, Icon } from "@xom/ui";
import { Calendar, Plus } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { OutsideFrame } from "#src/components/outside-frame.tsx";
import page from "#src/components/page.module.css";
import { useAccountSettings } from "#src/hooks/use-account-settings.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { occurrenceKey, replaceMeetup } from "#src/lib/calendar/week.ts";
import { calendarTimeZone } from "#src/lib/calendar/zoned-time.ts";
import { useRequireMe } from "#src/providers/auth.tsx";
import { MeetupForm } from "./_components/meetup-form.tsx";
import { RsvpControls } from "./_components/rsvp-controls.tsx";
import styles from "./page.module.css";

const KIND_LABELS: Record<Meetup["kind"], string> = {
  meeting: "Họp",
  work: "Làm việc",
  fun: "Giải trí",
  other: "Khác",
};

const STATUS_LABELS = {
  upcoming: "Sắp diễn ra",
  live: "Đang diễn ra",
  ended: "Đã xong",
  cancelled: "Đã huỷ",
} as const;

export default function SpaceMeetupsPage() {
  const me = useRequireMe();
  const { settings } = useAccountSettings();
  const { spaceId } = useParams<{ spaceId: string }>();
  const [meetups, setMeetups] = useState<Meetup[]>([]);
  const [space, setSpace] = useState<Space | null>(null);
  const [zones, setZones] = useState<Zone[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!me || !spaceId) return;
    const from = new Date(Date.now() - 7 * 24 * 60 * 60_000).toISOString();
    const to = new Date(Date.now() + 30 * 24 * 60 * 60_000).toISOString();
    setLoading(true);
    Promise.all([api.listMeetups(spaceId, from, to), api.zones(spaceId), api.space(spaceId)])
      .then(([m, z, s]) => {
        setMeetups(m.items);
        setZones(z.items);
        setSpace(s);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được lịch sự kiện."))
      .finally(() => setLoading(false));
  }, [me, spaceId]);

  if (!me) return <main className={page.loading}>Đang tải…</main>;

  const zoneNames = new Map(zones.map((z) => [z.zoneId, z.name]));
  const canCreateMeetup =
    space?.myRole === "owner" || space?.myRole === "admin" || space?.myRole === "member";

  return (
    <OutsideFrame>
      <main className={`${page.page} ${styles.narrow}`}>
        <div className={page.between}>
          <h1 className={page.title3xl}>Lịch sự kiện</h1>
          <div className={styles.rsvpRow}>
            <Link href={`/s/${spaceId}`}>
              <Button variant="ghost" size="sm">
                Về xóm
              </Button>
            </Link>
            {canCreateMeetup && (
              <Button size="sm" onClick={() => setShowForm((v) => !v)}>
                <Icon icon={Plus} size={16} />
                Tạo sự kiện
              </Button>
            )}
          </div>
        </div>

        {showForm && (
          <MeetupForm
            spaceId={spaceId}
            timeZone={calendarTimeZone(space, settings)}
            zones={zones}
            onCreated={(created) => {
              setMeetups((prev) => [...prev, created].sort((a, b) => a.startsAt.localeCompare(b.startsAt)));
              setShowForm(false);
            }}
            onCancel={() => setShowForm(false)}
          />
        )}

        {error && <p className={styles.error}>{error}</p>}

        {loading ? (
          <p>Đang tải…</p>
        ) : meetups.length === 0 ? (
          <CardTray>
            <Card>
              <EmptyState
                illustration={<Icon icon={Calendar} size={24} />}
                message="Chưa có sự kiện nào tuần này"
                action={
                  canCreateMeetup ? { label: "Tạo sự kiện", onClick: () => setShowForm(true) } : undefined
                }
              />
            </Card>
          </CardTray>
        ) : (
          <div className={styles.list}>
            {meetups.map((m) => {
              const status = meetupStatus(
                {
                  startsAt: new Date(m.startsAt).getTime(),
                  endsAt: new Date(m.endsAt).getTime(),
                  cancelledAt: m.cancelledAt ? new Date(m.cancelledAt).getTime() : null,
                },
                Date.now(),
              );
              return (
                <Card key={occurrenceKey(m)}>
                  <div className={styles.list}>
                    <div className={styles.row}>
                      <Link href={`/s/${spaceId}/meetups/${m.meetupId}`}>
                        <strong>{m.title}</strong>
                      </Link>
                      <div className={styles.rsvpRow}>
                        <Badge>{KIND_LABELS[m.kind]}</Badge>
                        <Badge>{STATUS_LABELS[status]}</Badge>
                      </div>
                    </div>
                    <div className={styles.meta}>
                      <span>
                        {new Date(m.startsAt).toLocaleString("vi-VN")} –{" "}
                        {new Date(m.endsAt).toLocaleTimeString("vi-VN")}
                      </span>
                      {m.zoneId && <span>· Phòng: {zoneNames.get(m.zoneId) ?? m.zoneId}</span>}
                      <span>· Chủ trì: {m.host.displayName}</span>
                    </div>
                    <RsvpControls
                      meetup={m}
                      onChange={(updated) => setMeetups((prev) => replaceMeetup(prev, updated))}
                    />
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </main>
    </OutsideFrame>
  );
}
