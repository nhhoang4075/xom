"use client";

import { Id, type Meetup } from "@xom/protocol";
import { useCallback, useEffect, useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import { replaceMeetup } from "#src/lib/calendar/week.ts";

type Detail = { key: string; meetup: Meetup | null };

export function useLinkedMeetup(
  spaceId: string,
  meetupId: string | null,
  occurrence: string | null,
  viewerId: string,
  revision: number,
  visible: boolean,
) {
  const [attempt, setAttempt] = useState(0);
  const [detail, setDetail] = useState<Detail | null>(null);
  const key = JSON.stringify([spaceId, meetupId, occurrence, viewerId, revision, attempt]);
  const valid = meetupId !== null && Id.safeParse(meetupId).success;
  const current = visible && valid && detail?.key === key ? detail : null;
  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  const replace = useCallback(
    (meetup: Meetup) => {
      if (meetup.spaceId !== spaceId || meetup.meetupId !== meetupId) return;
      setDetail((shown) => {
        const [next = meetup] =
          shown?.key === key && shown.meetup ? replaceMeetup([shown.meetup], meetup) : [];
        return { key, meetup: next };
      });
    },
    [spaceId, meetupId, key],
  );

  useEffect(() => {
    if (!visible || !valid || meetupId === null) return;
    let active = true;
    void api
      .getMeetup(meetupId, occurrence ?? undefined)
      .then((meetup) => {
        if (active)
          setDetail({
            key,
            meetup: meetup.spaceId === spaceId && meetup.meetupId === meetupId ? meetup : null,
          });
      })
      .catch(() => {
        if (active) setDetail({ key, meetup: null });
      });
    return () => {
      active = false;
      setDetail((current) => (current?.key === key ? null : current));
    };
  }, [visible, valid, key, spaceId, meetupId, occurrence]);

  return {
    meetup: current?.meetup ?? null,
    loading: visible && valid && current === null,
    unavailable: visible && (!valid || (current !== null && current.meetup === null)),
    reload,
    replace,
  };
}
