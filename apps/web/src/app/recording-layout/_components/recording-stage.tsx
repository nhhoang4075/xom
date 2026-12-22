"use client";

import {
  RecordingLayoutClient,
  type RecordingRoomSnapshot,
  type RecordingVideo,
} from "@xom/adapters/recorder/layout-client";
import { useEffect, useRef, useState } from "react";
import { type RecordingLayoutPerson, RecordingLayoutView } from "#src/components/recording-layout-view.tsx";
import {
  MAIN_SPEAKER_HOLD_MS,
  pickMainSpeaker,
  type SpeakerState,
  stripLayout,
} from "#src/lib/recording/main-speaker.ts";

function Video({ track, screen }: { track: RecordingVideo; screen?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    track.attach(element);
    return () => {
      track.detach(element);
    };
  }, [track]);
  return <video ref={ref} data-screen={screen || undefined} autoPlay muted playsInline />;
}

function elapsedStart(): number {
  return Date.now();
}

export function RecordingStage() {
  const audio = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLElement>(null);
  const [snapshot, setSnapshot] = useState<RecordingRoomSnapshot>({ people: [], loudestFirst: [] });
  const [mainId, setMainId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState<RecordingLayoutClient | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);

  useEffect(() => {
    const host = audio.current;
    if (!host) return;
    let disposed = false;
    let hold = 0;
    let state: SpeakerState = { mainId: null, candidate: null };
    const client = new RecordingLayoutClient(
      host,
      (next) => {
        window.clearTimeout(hold);
        const update = () => {
          if (!next.people.some((person) => person.userId === state.mainId)) {
            state = { mainId: null, candidate: null };
          }
          state = pickMainSpeaker(state, next.loudestFirst, performance.now());
          setMainId(state.mainId);
          if (state.candidate) {
            const remaining = MAIN_SPEAKER_HOLD_MS - (performance.now() - state.candidate.since);
            hold = window.setTimeout(update, Math.max(1, Math.ceil(remaining)));
          }
        };
        update();
        setSnapshot(next);
      },
      () => setFailed(true),
    );
    void client
      .connect()
      .then(() => {
        if (!disposed) setReady(client);
      })
      .catch(() => {
        if (!disposed) setFailed(true);
        void client.close().catch(() => {});
      });
    return () => {
      disposed = true;
      window.clearTimeout(hold);
      void client.close().catch(() => {});
    };
  }, []);

  const { people, loudestFirst } = snapshot;
  const screen = people.find((person) => person.screenExpected);
  const main = people.find((person) => person.userId === mainId) ?? people[0];
  const speakingIds = new Set(loudestFirst);
  const layoutPeople: RecordingLayoutPerson[] = people.map((person) => ({
    userId: person.userId,
    name: person.name,
    speaking: speakingIds.has(person.userId),
    muted: person.muted,
    sharing: person.screenExpected,
    cameraContent: person.camera ? <Video track={person.camera} /> : undefined,
  }));
  const screenContent = screen?.screen ? <Video track={screen.screen} screen /> : undefined;
  const { shown } = stripLayout(
    screen ? people : people.filter((person) => person.userId !== main?.userId),
    speakingIds,
  );
  const expectedVideos =
    Number(!!screen || !!main?.cameraExpected) + shown.filter((person) => person.cameraExpected).length;

  useEffect(() => {
    if (!ready || failed) return;
    let frame = 0;
    const start = () => {
      const videos = Array.from(stage.current?.querySelectorAll("video") ?? []);
      const readyVideos =
        videos.length === expectedVideos &&
        videos.every((element) => element.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA);
      if (ready.startWhenReady(readyVideos)) {
        setStartedAt((current) => current ?? elapsedStart());
      } else {
        frame = window.requestAnimationFrame(start);
      }
    };
    frame = window.requestAnimationFrame(start);
    return () => window.cancelAnimationFrame(frame);
  }, [ready, expectedVideos, failed]);

  return (
    <RecordingLayoutView
      stageRef={stage}
      audioHostRef={audio}
      people={layoutPeople}
      mainSpeakerId={mainId}
      startedAt={startedAt}
      screenContent={screenContent}
      screenMode="media"
      errorMessage={failed ? "Không thể kết nối trang ghi." : undefined}
    />
  );
}
