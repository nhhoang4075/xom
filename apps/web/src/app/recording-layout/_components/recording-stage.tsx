"use client";

import {
  RecordingLayoutClient,
  type RecordingParticipant,
  type RecordingRoomSnapshot,
  type RecordingVideo,
} from "@xom/adapters/recorder/layout-client";
import { photoInitial } from "@xom/ui";
import { useEffect, useRef, useState } from "react";
import {
  MAIN_SPEAKER_HOLD_MS,
  pickMainSpeaker,
  type SpeakerState,
  stripLayout,
} from "#src/lib/recording/main-speaker.ts";
import styles from "./recording-stage.module.css";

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
  return (
    <video ref={ref} className={styles.video} data-screen={screen || undefined} autoPlay muted playsInline />
  );
}

function Tile({ person }: { person: RecordingParticipant }) {
  return (
    <li className={styles.tile}>
      {person.camera ? (
        <Video track={person.camera} />
      ) : (
        <span aria-hidden="true">{photoInitial(person.name)}</span>
      )}
      <span className={styles.name}>{person.name}</span>
    </li>
  );
}

export function RecordingStage() {
  const audio = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLElement>(null);
  const [snapshot, setSnapshot] = useState<RecordingRoomSnapshot>({ people: [], loudestFirst: [] });
  const [mainId, setMainId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState<RecordingLayoutClient | null>(null);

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
  const { shown, hidden } = stripLayout(
    screen ? people : people.filter((person) => person !== main),
    new Set(loudestFirst),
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
      // No-media rooms can start at once; Egress times out if active tracks never become ready.
      if (!ready.startWhenReady(readyVideos)) frame = window.requestAnimationFrame(start);
    };
    frame = window.requestAnimationFrame(start);
    return () => window.cancelAnimationFrame(frame);
  }, [ready, expectedVideos, failed]);

  return (
    <main ref={stage} className={styles.viewport}>
      <div ref={audio} className={styles.audio} aria-hidden="true" />
      <div className={styles.frame}>
        <header className={styles.bar}>
          <strong>REC</strong>
          <span>Trang ghi</span>
        </header>
        {failed ? (
          <p className={styles.error}>Không thể kết nối trang ghi.</p>
        ) : (
          <div className={styles.body}>
            <ul className={styles.stage} aria-label="Khung chính">
              {screen ? (
                <li className={styles.tile}>
                  {screen.screen ? <Video track={screen.screen} screen /> : null}
                  <span className={styles.name}>{screen.name} đang chia sẻ màn hình</span>
                </li>
              ) : main ? (
                <Tile person={main} />
              ) : null}
            </ul>
            <ul className={styles.people} aria-label="Người trong phòng">
              {shown.map((person) => (
                <Tile key={person.userId} person={person} />
              ))}
              {hidden > 0 ? <li className={styles.tile}>+{hidden} người khác</li> : null}
            </ul>
          </div>
        )}
      </div>
    </main>
  );
}
