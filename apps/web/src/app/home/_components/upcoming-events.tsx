"use client";

import { useQuery } from "@tanstack/react-query";
import { Button, EmptyState, Icon, Skeleton } from "@xom/ui";
import { CalendarDays } from "lucide-react";
import Link from "next/link";
import { RsvpButtons } from "#src/app/s/[spaceId]/_components/calendar/rsvp-buttons.tsx";
import { useAccountSettings } from "#src/hooks/use-account-settings.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { meetupPageHref } from "#src/lib/calendar/meetup-route.ts";
import { upcomingEvents } from "#src/lib/calendar/upcoming-events.ts";
import { dateLabel, occurrenceKey, timeRange } from "#src/lib/calendar/week.ts";
import { calendarTimeZone } from "#src/lib/calendar/zoned-time.ts";
import styles from "./side-panels.module.css";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function UpcomingEvents({ userId }: { userId: string }) {
  const { settings } = useAccountSettings();
  const query = useQuery({
    queryKey: ["upcoming-events", userId],
    queryFn: async () => {
      const now = Date.now();
      const from = new Date(now).toISOString();
      const to = new Date(now + WEEK_MS).toISOString();
      const { items } = await api.mySpaces();
      const responses = await Promise.allSettled(
        items.map(async ({ space }) => ({
          spaceName: space.name,
          timezone: space.timezone,
          items: (await api.listMeetups(space.spaceId, from, to)).items,
        })),
      );
      const available = responses.flatMap((response) =>
        response.status === "fulfilled" ? [response.value] : [],
      );
      return {
        events: upcomingEvents(available, now),
        incomplete: available.length !== responses.length,
      };
    },
    refetchInterval: 30_000,
  });

  if (query.isPending) return <Skeleton />;
  if (query.isError)
    return (
      <Button className={styles.retry} onClick={() => void query.refetch()}>
        Không tải được lịch. Thử lại
      </Button>
    );
  return (
    <div className={styles.events}>
      {query.data.incomplete ? (
        <Button className={styles.retry} onClick={() => void query.refetch()}>
          Chưa tải được một số lịch. Thử lại
        </Button>
      ) : null}
      {!query.data.incomplete && !query.data.events.length ? (
        <EmptyState illustration={<Icon icon={CalendarDays} size={24} />} message="Chưa có sự kiện sắp tới" />
      ) : null}
      {query.data.events.map(({ meetup, spaceName, timezone }) => {
        const timeZone = calendarTimeZone({ timezone }, settings);
        return (
          <div key={occurrenceKey(meetup)} className={styles.event}>
            <Link className={styles.eventTitle} href={meetupPageHref(meetup)}>
              {meetup.title}
            </Link>
            <time className={styles.eventMeta} dateTime={meetup.startsAt}>
              {dateLabel(meetup.startsAt, timeZone)} · {timeRange(meetup, timeZone)}
            </time>
            <span className={styles.eventMeta}>{spaceName}</span>
            <RsvpButtons compact meetup={meetup} onChange={() => void query.refetch()} />
          </div>
        );
      })}
    </div>
  );
}
