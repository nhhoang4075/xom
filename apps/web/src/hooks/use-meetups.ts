"use client";

import type { Meetup } from "@xom/protocol";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";

export type MeetupsState = {
  meetups: Meetup[];
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  replace: (meetup: Meetup) => void;
  remove: (meetupId: string) => void;
};

export function useMeetups(spaceId: string, from: Date, to: Date, visible: boolean): MeetupsState {
  const [meetups, setMeetups] = useState<Meetup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);
  const fromIso = from.toISOString();
  const toIso = to.toISOString();

  const reload = useCallback(async () => {
    const id = ++requestId.current;
    setError(null);
    try {
      const result = await api.listMeetups(spaceId, fromIso, toIso);
      if (requestId.current === id) setMeetups(result.items);
    } catch (e) {
      if (requestId.current === id) setError(e instanceof Error ? e.message : "Không tải được lịch.");
    } finally {
      if (requestId.current === id) setLoading(false);
    }
  }, [spaceId, fromIso, toIso]);

  useEffect(() => {
    if (!visible) return;
    setLoading(true);
    void reload();
    return () => {
      requestId.current++;
    };
  }, [visible, reload]);

  const replace = useCallback((meetup: Meetup) => {
    setMeetups((current) =>
      current.some((item) => item.meetupId === meetup.meetupId)
        ? current.map((item) => (item.meetupId === meetup.meetupId ? meetup : item))
        : [...current, meetup],
    );
  }, []);

  const remove = useCallback((meetupId: string) => {
    setMeetups((current) => current.filter((item) => item.meetupId !== meetupId));
  }, []);

  return { meetups, loading, error, reload, replace, remove };
}
