"use client";

import type { Meetup, Space, Zone } from "@xom/protocol";
import { Button, Card, EmptyState, Icon, Skeleton } from "@xom/ui";
import { ArrowLeft, Calendar, Plus } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { MeetupDialog } from "#src/app/s/[spaceId]/_components/calendar/meetup-dialog.tsx";
import { RsvpButtons } from "#src/app/s/[spaceId]/_components/calendar/rsvp-buttons.tsx";
import { OutsideFrame } from "#src/components/outside-frame.tsx";
import page from "#src/components/page.module.css";
import { api } from "#src/lib/api/endpoints.ts";
import { KIND_LABELS } from "#src/lib/calendar/labels.ts";
import { dateLabel, dayKey, meetupStatus, timeRange } from "#src/lib/calendar/week.ts";
import { useRequireMe } from "#src/providers/auth.tsx";
import styles from "./page.module.css";

const STATUS_LABELS = { live: "Đang diễn ra", ended: "Đã xong", cancelled: "Đã huỷ" } as const;

export default function SpaceMeetupsPage() {
  const me = useRequireMe();
  const router = useRouter();
  const { spaceId } = useParams<{ spaceId: string }>();
  const [meetups, setMeetups] = useState<Meetup[]>([]);
  const [space, setSpace] = useState<Space | null>(null);
  const [zones, setZones] = useState<Zone[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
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
  const canCreate = space?.myRole === "owner" || space?.myRole === "admin" || space?.myRole === "member";

  return (
    <OutsideFrame>
      <main className={`${page.page} ${styles.narrow}`}>
        <div className={styles.header}>
          <Button variant="icon" aria-label="Về xóm" onClick={() => router.push(`/s/${spaceId}`)}>
            <Icon icon={ArrowLeft} size={20} />
          </Button>
          <h1 className={`${page.title2xl} ${styles.pageTitle}`}>Lịch sự kiện</h1>
          {canCreate ? (
            <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
              <Icon icon={Plus} size={16} />
              Tạo
            </Button>
          ) : null}
        </div>

        {canCreate ? (
          <MeetupDialog
            key={creating ? "open" : "closed"}
            spaceId={spaceId}
            initialDate={dayKey(new Date())}
            zones={zones.map((zone) => ({ zoneId: zone.zoneId, name: zone.name, closed: false }))}
            open={creating}
            onOpenChange={setCreating}
            onCreated={(created) =>
              setMeetups((prev) => [...prev, created].sort((a, b) => a.startsAt.localeCompare(b.startsAt)))
            }
          />
        ) : null}

        {error ? <p className={styles.error}>{error}</p> : null}

        {loading ? (
          <Skeleton variant="card" />
        ) : meetups.length === 0 ? (
          <Card>
            <EmptyState
              illustration={<Icon icon={Calendar} size={24} />}
              message="Chưa có sự kiện nào"
              action={canCreate ? { label: "Tạo sự kiện", onClick: () => setCreating(true) } : undefined}
            />
          </Card>
        ) : (
          <ul className={styles.list}>
            {meetups.map((meetup) => {
              const status = meetupStatus(meetup, Date.now());
              const zoneName = meetup.zoneId ? zoneNames.get(meetup.zoneId) : undefined;
              return (
                <li key={meetup.meetupId}>
                  <Card className={styles.item}>
                    <div className={styles.itemText} data-status={status}>
                      <Link className={styles.itemTitle} href={`/s/${spaceId}/meetups/${meetup.meetupId}`}>
                        {meetup.title}
                      </Link>
                      <span className={styles.meta}>
                        {dateLabel(meetup.startsAt)} · {timeRange(meetup)}
                      </span>
                      <span className={styles.meta}>
                        {[
                          KIND_LABELS[meetup.kind],
                          zoneName,
                          status === "upcoming" ? null : STATUS_LABELS[status],
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </div>
                    {status === "cancelled" || status === "ended" ? null : (
                      <RsvpButtons
                        compact
                        counts
                        meetup={meetup}
                        onChange={(updated) =>
                          setMeetups((prev) =>
                            prev.map((item) => (item.meetupId === updated.meetupId ? updated : item)),
                          )
                        }
                      />
                    )}
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </OutsideFrame>
  );
}
