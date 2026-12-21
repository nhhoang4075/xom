"use client";

import { Icon, photoColor, photoInitial } from "@xom/ui";
import { MicOff, Monitor } from "lucide-react";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { pickMainSpeaker, stripLayout } from "#src/lib/recording/main-speaker.ts";
import styles from "./recording-layout.module.css";
import { DEMO_RECORDING_ROOM, DEMO_SHARED_NOTES } from "./recording-layout-fixture.ts";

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

function useShareActive() {
  const [active, setActive] = useState(true);
  useEffect(() => {
    setActive(new URLSearchParams(window.location.search).get("share") !== "0");
  }, []);
  return active;
}

function useDemoPeople(base: typeof DEMO_RECORDING_ROOM.people) {
  const [count, setCount] = useState(base.length);
  useEffect(() => {
    const value = Number(new URLSearchParams(window.location.search).get("people"));
    if (Number.isInteger(value) && value > 0) setCount(value);
  }, []);
  return Array.from({ length: count }, (_, index) => {
    const known = base[index];
    if (known) return known;
    return {
      userId: `0194ef12-9a6b-7b39-ae29-31e62581c2${String(index).padStart(2, "0")}`,
      name: `Thành viên ${index + 1}`,
      speaking: false,
      muted: index % 2 === 0,
      sharing: false,
    };
  });
}

function useElapsed() {
  const [startedAt] = useState(() => Date.now() - 754_000);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - startedAt) / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}

export function RecordingLayoutStage() {
  const room = DEMO_RECORDING_ROOM;
  const sharing = useShareActive();
  const scale = useFit();
  const sharer = room.people.find((person) => person.sharing);
  const ready = useRef(false);
  const elapsed = useElapsed();

  useEffect(() => {
    const root = document.documentElement;
    const previous = root.getAttribute("data-theme");
    root.setAttribute("data-theme", "dark");
    return () => {
      if (previous) root.setAttribute("data-theme", previous);
      else root.removeAttribute("data-theme");
    };
  }, []);

  useEffect(() => {
    if (ready.current) return;
    ready.current = true;
    console.log("START_RECORDING");
  }, []);

  const people = useDemoPeople(room.people);
  const speakingIds = new Set(people.filter((person) => person.speaking).map((person) => person.userId));
  const mainId = pickMainSpeaker(
    { mainId: null, candidate: null },
    people.filter((person) => person.speaking).map((person) => person.userId),
    0,
  ).mainId;
  const speaker = people.find((person) => person.userId === mainId) ?? people[0];
  const showShare = sharing && sharer !== undefined;
  const { shown, hidden } = stripLayout(
    showShare ? people : people.filter((person) => person !== speaker),
    speakingIds,
  );

  const tile = (person: (typeof people)[number], main: boolean) => (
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
      <span className={styles.avatar} aria-hidden="true">
        {photoInitial(person.name)}
      </span>
      <span className={styles.name}>{person.name}</span>
      {person.muted ? (
        <span className={styles.muted} role="img" aria-label="Đã tắt mic">
          <Icon icon={MicOff} />
        </span>
      ) : null}
    </li>
  );

  return (
    <div className={styles.viewport}>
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
          <strong>{room.zoneName}</strong>
          <span className={styles.elapsed}>{elapsed}</span>
        </header>
        <main className={styles.body}>
          <ul className={styles.stage} aria-label="Khung chính">
            {showShare ? (
              <li className={styles.screenTile} aria-label="Màn hình được chia sẻ">
                <div className={styles.screen}>
                  {DEMO_SHARED_NOTES.map((note) => (
                    <div key={note.text} className={styles.note} data-tone={note.tone}>
                      {note.text}
                    </div>
                  ))}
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
        </main>
      </div>
    </div>
  );
}
