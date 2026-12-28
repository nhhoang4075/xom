"use client";

import type { Meetup, MeetupRsvp, Space, Zone } from "@xom/protocol";
import { Badge, Button, Card, Icon, Skeleton } from "@xom/ui";
import { ArrowLeft } from "lucide-react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { CancelMeetupButton } from "#src/app/s/[spaceId]/_components/calendar/cancel-meetup-button.tsx";
import { CopyMeetupLinkButton } from "#src/app/s/[spaceId]/_components/calendar/copy-meetup-link-button.tsx";
import { MeetupAttendance } from "#src/app/s/[spaceId]/_components/calendar/meetup-attendance.tsx";
import { MeetupFacts } from "#src/app/s/[spaceId]/_components/calendar/meetup-facts.tsx";
import { MeetupMinutes } from "#src/app/s/[spaceId]/_components/calendar/meetup-minutes.tsx";
import { MeetupRecap } from "#src/app/s/[spaceId]/_components/calendar/meetup-recap.tsx";
import { MeetupReplies } from "#src/app/s/[spaceId]/_components/calendar/meetup-replies.tsx";
import { RsvpButtons } from "#src/app/s/[spaceId]/_components/calendar/rsvp-buttons.tsx";
import styles from "#src/app/s/[spaceId]/meetups/page.module.css";
import { CommentThread } from "#src/components/comment-thread.tsx";
import { OutsideFrame } from "#src/components/outside-frame.tsx";
import page from "#src/components/page.module.css";
import { useAccountSettings } from "#src/hooks/use-account-settings.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { KIND_LABELS } from "#src/lib/calendar/labels.ts";
import type { MeetupEditScope } from "#src/lib/calendar/meetup-changes.ts";
import { linkedOccurrenceOf, MEETUP_OCCURRENCE_PARAM, meetupHref } from "#src/lib/calendar/meetup-route.ts";
import { meetupStatus, replaceMeetup } from "#src/lib/calendar/week.ts";
import { calendarTimeZone } from "#src/lib/calendar/zoned-time.ts";
import { useRequireMe } from "#src/providers/auth.tsx";

const STATUS_LABELS = { live: "Đang diễn ra", ended: "Đã xong", cancelled: "Đã huỷ" } as const;

export default function MeetupDetailPage() {
  const me = useRequireMe();
  const router = useRouter();
  const { spaceId, meetupId } = useParams<{ spaceId: string; meetupId: string }>();
  const occurrence = useSearchParams().get(MEETUP_OCCURRENCE_PARAM) ?? undefined;
  const { settings } = useAccountSettings();
  const [meetup, setMeetup] = useState<Meetup | null>(null);
  const [rsvps, setRsvps] = useState<MeetupRsvp[]>([]);
  const [space, setSpace] = useState<Space | null>(null);
  const [zones, setZones] = useState<Zone[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!me || !meetupId || !spaceId) return;
    Promise.all([
      api.getMeetup(meetupId, occurrence),
      api.listRsvps(meetupId),
      api.space(spaceId),
      api.zones(spaceId),
    ])
      .then(([m, r, s, z]) => {
        setMeetup(m);
        setRsvps(r.items);
        setSpace(s);
        setZones(z.items);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được sự kiện."));
  }, [me, meetupId, occurrence, spaceId]);

  if (!me) return <main className={page.loading}>Đang tải…</main>;

  async function cancel(scope: MeetupEditScope) {
    if (!meetup) return;
    setError(null);
    try {
      await api.cancelMeetup(meetupId, scope === "occurrence" ? meetup.occurrence : undefined);
      setMeetup(await api.getMeetup(meetupId, linkedOccurrenceOf(meetup)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không huỷ được sự kiện.");
    }
  }

  async function changeRsvp(updated: Meetup) {
    setMeetup((current) => (current ? (replaceMeetup([current], updated)[0] ?? updated) : updated));
    const list = await api.listRsvps(updated.meetupId);
    setRsvps(list.items);
  }

  const timeZone = calendarTimeZone(space, settings);
  const canManage =
    meetup !== null &&
    (meetup.host.userId === me.userId || space?.myRole === "owner" || space?.myRole === "admin");
  const status = meetup ? meetupStatus(meetup, Date.now()) : null;
  const zoneName = meetup?.zoneId ? zones.find((z) => z.zoneId === meetup.zoneId)?.name : undefined;

  return (
    <OutsideFrame>
      <main className={`${page.page} ${styles.narrow}`}>
        {error ? <p className={styles.error}>{error}</p> : null}

        {meetup ? null : (
          <div className={styles.header}>
            <Button
              variant="icon"
              aria-label="Mở trong xóm"
              onClick={() => router.push(meetupHref(spaceId, meetupId, occurrence))}
            >
              <Icon icon={ArrowLeft} size={20} />
            </Button>
          </div>
        )}
        {!meetup || !status ? (
          error ? null : (
            <Skeleton variant="card" />
          )
        ) : (
          <>
            <Card className={styles.detail}>
              <div className={styles.header}>
                <Button
                  variant="icon"
                  aria-label="Mở trong xóm"
                  onClick={() => router.push(meetupHref(spaceId, meetupId, linkedOccurrenceOf(meetup)))}
                >
                  <Icon icon={ArrowLeft} size={20} />
                </Button>
                <h1 className={`${page.title2xl} ${styles.pageTitle}`}>{meetup.title}</h1>
                <CopyMeetupLinkButton meetup={meetup} onError={setError} />
                {canManage && (status === "upcoming" || status === "live") ? (
                  <CancelMeetupButton meetup={meetup} onConfirm={cancel} />
                ) : null}
              </div>
              <div className={styles.badges}>
                <Badge>{KIND_LABELS[meetup.kind]}</Badge>
                {status === "upcoming" ? null : <Badge>{STATUS_LABELS[status]}</Badge>}
                {meetup.reserveZone ? <Badge>Đã giữ phòng</Badge> : null}
              </div>
              <MeetupFacts meetup={meetup} timeZone={timeZone} zoneName={zoneName} />
              {meetup.description ? <p className={styles.description}>{meetup.description}</p> : null}
              {status === "cancelled" ? null : (
                <RsvpButtons counts meetup={meetup} onChange={(updated) => void changeRsvp(updated)} />
              )}
              <MeetupReplies rsvps={rsvps} />
              <MeetupMinutes
                meetup={meetup}
                onOpen={(noteId) => router.push(`/s/${encodeURIComponent(spaceId)}?note=${noteId}`)}
              />
              <MeetupAttendance meetup={meetup} />
              <MeetupRecap meetup={meetup} me={me} />
            </Card>

            <Card className={styles.detail}>
              <strong>Bình luận</strong>
              <CommentThread
                targetKind="meetup"
                targetId={meetupId}
                me={me}
                oldestFirst
                readOnly={!space?.myRole || space.myRole === "guest"}
              />
            </Card>
          </>
        )}
      </main>
    </OutsideFrame>
  );
}
