"use client";

import type { Meetup } from "@xom/protocol";
import { useEffect, useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import { linkedOccurrenceOf } from "#src/lib/calendar/meetup-route.ts";

const RETRY_MS = 2000;
const MAX_TRIES = 15;
const MAX_TIMER_MS = 2_147_483_647;

export function useMinutesNote(meetup: Meetup): string | null {
  const [opened, setOpened] = useState<string | null>(null);
  const { meetupId, notesCollabDocId } = meetup;
  const occurrence = linkedOccurrenceOf(meetup);
  const startsAt = Date.parse(meetup.startsAt);
  const waiting = notesCollabDocId === null && meetup.createNotes && meetup.cancelledAt === null;

  useEffect(() => {
    if (!waiting) return;
    let active = true;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout>;
    const waitForStart = () => {
      timer = setTimeout(check, Math.min(Math.max(startsAt - Date.now(), 0), MAX_TIMER_MS));
    };
    const check = async () => {
      if (Date.now() < startsAt) return waitForStart();
      const latest = await api.getMeetup(meetupId, occurrence).catch(() => null);
      if (!active) return;
      if (latest?.notesCollabDocId) setOpened(latest.notesCollabDocId);
      else if (++tries < MAX_TRIES) timer = setTimeout(check, RETRY_MS);
    };
    waitForStart();
    return () => {
      active = false;
      clearTimeout(timer);
      setOpened(null);
    };
  }, [waiting, startsAt, meetupId, occurrence]);

  return notesCollabDocId ?? opened;
}
