"use client";

import type { Meetup } from "@xom/protocol";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import { replaceMeetup } from "#src/lib/calendar/week.ts";

export type MeetupsState = {
  meetups: Meetup[];
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  replace: (meetup: Meetup) => void;
  remove: (meetupId: string) => void;
};

type CalendarData = { spaceId: string; from: number; to: number; items: Meetup[] };

export function useMeetups(spaceId: string, from: Date, to: Date, visible: boolean): MeetupsState {
  const [data, setData] = useState<CalendarData | null>(null);
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
  const requestId = useRef(0);
  const active = useRef<string | null>(null);
  const cached = data?.spaceId === spaceId ? data : null;
  const covered = cached && cached.from <= from.getTime() && cached.to >= to.getTime();
  const start = covered ? cached.from : from.getTime();
  const end = covered ? cached.to : to.getTime();
  const key = `${spaceId}:${start}:${end}`;
  const error = failure?.key === key ? failure.message : null;

  const reload = useCallback(async () => {
    if (active.current !== key) return;
    const id = ++requestId.current;
    setFailure(null);
    try {
      const result = await api.listMeetups(
        spaceId,
        new Date(start).toISOString(),
        new Date(end).toISOString(),
      );
      if (requestId.current === id) setData({ spaceId, from: start, to: end, items: result.items });
    } catch (e) {
      if (requestId.current === id) {
        setFailure({ key, message: e instanceof Error ? e.message : "Không tải được lịch." });
      }
    }
  }, [key, spaceId, start, end]);

  useEffect(() => {
    if (!visible) return;
    active.current = key;
    void reload();
    return () => {
      active.current = null;
      requestId.current++;
      setFailure(null);
    };
  }, [visible, key, reload]);

  const update = useCallback(
    (change: (items: Meetup[]) => Meetup[]) => {
      if (active.current !== key) return;
      requestId.current++;
      setData((current) =>
        current?.spaceId === spaceId ? { ...current, items: change(current.items) } : current,
      );
      if (!covered) void reload();
    },
    [key, spaceId, covered, reload],
  );

  const replace = useCallback(
    (meetup: Meetup) => {
      if (meetup.spaceId !== spaceId) return;
      update((items) =>
        items.some((item) => item.meetupId === meetup.meetupId)
          ? replaceMeetup(items, meetup)
          : [...items, meetup],
      );
    },
    [spaceId, update],
  );

  const remove = useCallback(
    (meetupId: string) => {
      update((items) => items.filter((item) => item.meetupId !== meetupId));
    },
    [update],
  );

  const meetups =
    cached?.items.filter((item) => {
      const time = Date.parse(item.startsAt);
      return time >= from.getTime() && time < to.getTime();
    }) ?? [];
  return { meetups, loading: visible && !covered && error === null, error, reload, replace, remove };
}
