"use client";

import { Icon, photoColor, photoInitial } from "@xom/ui";
import { MicOff, Monitor } from "lucide-react";
import { type CSSProperties, type ReactNode, type Ref, useEffect, useState } from "react";
import { stripLayout } from "#src/lib/recording/main-speaker.ts";
import styles from "./recording-layout-view.module.css";

export interface RecordingLayoutPerson {
  userId: string;
  name: string;
  speaking: boolean;
  muted: boolean;
  sharing?: boolean;
  cameraContent?: ReactNode;
}

interface RecordingLayoutViewProps {
  people: readonly RecordingLayoutPerson[];
  mainSpeakerId: string | null;
  startedAt: number | null;
  zoneName?: string;
  screenContent?: ReactNode;
  screenMode?: "fixture" | "media";
  errorMessage?: string;
  stageRef?: Ref<HTMLElement>;
  audioHostRef?: Ref<HTMLDivElement>;
}

function useFit() {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / 1920, window.innerHeight / 1080));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  return scale;
}

function useElapsed(startedAt: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (startedAt === null) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [startedAt]);
  const seconds = startedAt === null ? 0 : Math.max(0, Math.floor((now - startedAt) / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}

function useDarkTheme() {
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.getAttribute("data-theme");
    root.setAttribute("data-theme", "dark");
    return () => {
      if (previous) root.setAttribute("data-theme", previous);
      else root.removeAttribute("data-theme");
    };
  }, []);
}

export function RecordingLayoutView({
  people,
  mainSpeakerId,
  startedAt,
  zoneName,
  screenContent,
  screenMode = "media",
  errorMessage,
  stageRef,
  audioHostRef,
}: RecordingLayoutViewProps) {
  const scale = useFit();
  const elapsed = useElapsed(startedAt);
  useDarkTheme();

  const sharer = people.find((person) => person.sharing);
  const speaker = people.find((person) => person.userId === mainSpeakerId) ?? people[0];
  const speakingIds = new Set(people.filter((person) => person.speaking).map((person) => person.userId));
  const { shown, hidden } = stripLayout(
    sharer ? people : people.filter((person) => person.userId !== speaker?.userId),
    speakingIds,
  );

  const tile = (person: RecordingLayoutPerson, main: boolean) => (
    <li
      key={person.userId}
      className={styles.tile}
      data-main={main || undefined}
      data-speaking={person.speaking || undefined}
      style={
        {
          "--tone": `var(--xom-color-photo-${photoColor(person.userId)})`,
          "--tone-text": `var(--xom-color-photo-${photoColor(person.userId)}-text)`,
        } as CSSProperties
      }
    >
      {person.cameraContent ? (
        <div className={styles.camera}>{person.cameraContent}</div>
      ) : (
        <span className={styles.avatar} aria-hidden="true">
          {photoInitial(person.name)}
        </span>
      )}
      <span className={styles.name}>{person.name}</span>
      {person.muted ? (
        <span className={styles.muted} role="img" aria-label="Đã tắt mic">
          <Icon icon={MicOff} />
        </span>
      ) : null}
    </li>
  );

  return (
    <main ref={stageRef} className={styles.viewport}>
      {audioHostRef ? <div ref={audioHostRef} className={styles.audio} aria-hidden="true" /> : null}
      <div
        className={styles.frame}
        data-recording-frame=""
        style={{ transform: `translate(-50%, -50%) scale(${scale})` }}
      >
        <header className={styles.bar}>
          <span className={styles.rec}>
            <span className={styles.light} />
            REC
          </span>
          {zoneName ? <strong>{zoneName}</strong> : null}
          <span className={styles.elapsed}>{elapsed}</span>
        </header>
        {errorMessage ? (
          <p className={styles.error}>{errorMessage}</p>
        ) : (
          <div className={styles.body}>
            <ul className={styles.stage} aria-label="Khung chính">
              {sharer ? (
                <li className={styles.screenTile} aria-label="Màn hình được chia sẻ">
                  <div className={styles.screen} data-mode={screenMode}>
                    {screenContent}
                  </div>
                  <span className={styles.sharer}>
                    <Icon icon={Monitor} />
                    {sharer.name} đang chia sẻ màn hình
                  </span>
                </li>
              ) : speaker ? (
                tile(speaker, true)
              ) : null}
            </ul>
            <ul className={styles.people} aria-label="Người trong phòng">
              {shown.map((person) => tile(person, false))}
              {hidden > 0 ? <li className={styles.more}>+{hidden} người khác</li> : null}
            </ul>
          </div>
        )}
      </div>
    </main>
  );
}
