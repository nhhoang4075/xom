"use client";

import { meetupStatus } from "@xom/core/rules";
import type { Meetup, MeetupRsvp, Space, Zone } from "@xom/protocol";
import { Badge, Button, Card } from "@xom/ui";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { OutsideFrame } from "#src/components/outside-frame.tsx";
import page from "#src/components/page.module.css";
import { api } from "#src/lib/api/endpoints.ts";
import { useRequireMe } from "#src/providers/auth.tsx";
import { RsvpControls } from "../_components/rsvp-controls.tsx";
import styles from "../page.module.css";

const KIND_LABELS: Record<Meetup["kind"], string> = {
  meeting: "Họp",
  work: "Làm việc",
  fun: "Giải trí",
  other: "Khác",
};

const ANSWER_LABELS: Record<MeetupRsvp["answer"], string> = {
  yes: "Tham gia",
  maybe: "Có thể",
  no: "Không",
};

const STATUS_LABELS = {
  upcoming: "Sắp diễn ra",
  live: "Đang diễn ra",
  ended: "Đã xong",
  cancelled: "Đã huỷ",
} as const;

export default function MeetupDetailPage() {
  const me = useRequireMe();
  const { spaceId, meetupId } = useParams<{ spaceId: string; meetupId: string }>();
  const [meetup, setMeetup] = useState<Meetup | null>(null);
  const [rsvps, setRsvps] = useState<MeetupRsvp[]>([]);
  const [space, setSpace] = useState<Space | null>(null);
  const [zones, setZones] = useState<Zone[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!me || !meetupId || !spaceId) return;
    Promise.all([api.getMeetup(meetupId), api.listRsvps(meetupId), api.space(spaceId), api.zones(spaceId)])
      .then(([m, r, s, z]) => {
        setMeetup(m);
        setRsvps(r.items);
        setSpace(s);
        setZones(z.items);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được sự kiện."));
  }, [me, meetupId, spaceId]);

  if (!me) return <main className={page.loading}>Đang tải…</main>;

  async function handleCancel() {
    if (!meetup) return;
    setBusy(true);
    setError(null);
    try {
      await api.cancelMeetup(meetup.meetupId);
      setMeetup(await api.getMeetup(meetup.meetupId));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không huỷ được sự kiện.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRsvpChange(updated: Meetup) {
    setMeetup(updated);
    const list = await api.listRsvps(updated.meetupId);
    setRsvps(list.items);
  }

  const canManage =
    meetup !== null &&
    (meetup.host.userId === me.userId || space?.myRole === "owner" || space?.myRole === "admin");

  const status = meetup
    ? meetupStatus(
        {
          startsAt: new Date(meetup.startsAt).getTime(),
          endsAt: new Date(meetup.endsAt).getTime(),
          cancelledAt: meetup.cancelledAt ? new Date(meetup.cancelledAt).getTime() : null,
        },
        Date.now(),
      )
    : null;

  const zoneName = meetup?.zoneId ? zones.find((z) => z.zoneId === meetup.zoneId)?.name : null;

  return (
    <OutsideFrame>
      <main className={`${page.page} ${styles.narrow}`}>
        <div className={page.between}>
          <Link href={`/s/${spaceId}/meetups`}>
            <Button variant="ghost" size="sm">
              ← Lịch sự kiện
            </Button>
          </Link>
          {canManage && meetup && !meetup.cancelledAt && (
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => void handleCancel()}>
              Huỷ sự kiện
            </Button>
          )}
        </div>

        {error && <p className={styles.error}>{error}</p>}

        {!meetup ? (
          <p>Đang tải…</p>
        ) : (
          <>
            <Card>
              <div className={styles.list}>
                <div className={styles.row}>
                  <h1 className={page.title3xl}>{meetup.title}</h1>
                  <div className={styles.rsvpRow}>
                    <Badge>{KIND_LABELS[meetup.kind]}</Badge>
                    {status && <Badge>{STATUS_LABELS[status]}</Badge>}
                  </div>
                </div>
                <div className={styles.meta}>
                  <span>
                    {new Date(meetup.startsAt).toLocaleString("vi-VN")} –{" "}
                    {new Date(meetup.endsAt).toLocaleString("vi-VN")}
                  </span>
                  {zoneName && <span>· Phòng: {zoneName}</span>}
                  {meetup.reserveZone && <span>· Đã giữ chỗ phòng</span>}
                  <span>· Chủ trì: {meetup.host.displayName}</span>
                </div>
                {meetup.description && <p>{meetup.description}</p>}
                <RsvpControls meetup={meetup} onChange={(m) => void handleRsvpChange(m)} />
              </div>
            </Card>

            <Card>
              <div className={styles.list}>
                <strong>Danh sách trả lời ({rsvps.length})</strong>
                {rsvps.length === 0 ? (
                  <p className={styles.meta}>Chưa có ai trả lời.</p>
                ) : (
                  rsvps.map((r) => (
                    <div key={r.user.userId} className={styles.row}>
                      <span>{r.user.displayName}</span>
                      <Badge>{ANSWER_LABELS[r.answer]}</Badge>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </>
        )}
      </main>
    </OutsideFrame>
  );
}
