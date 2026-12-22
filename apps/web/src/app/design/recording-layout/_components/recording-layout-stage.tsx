"use client";

import { useEffect, useState } from "react";
import { type RecordingLayoutPerson, RecordingLayoutView } from "#src/components/recording-layout-view.tsx";
import { pickMainSpeaker } from "#src/lib/recording/main-speaker.ts";
import { DEMO_RECORDING_ROOM, DEMO_SHARED_NOTES } from "./recording-layout-fixture.ts";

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

export function RecordingLayoutStage() {
  const [startedAt] = useState(() => Date.now() - 754_000);
  const sharing = useShareActive();
  const people = useDemoPeople(DEMO_RECORDING_ROOM.people);
  const layoutPeople: RecordingLayoutPerson[] = people.map((person) => ({
    userId: person.userId,
    name: person.name,
    speaking: person.speaking,
    muted: person.muted,
    sharing: sharing && person.sharing,
  }));
  const speakerId = pickMainSpeaker(
    { mainId: null, candidate: null },
    people.filter((person) => person.speaking).map((person) => person.userId),
    0,
  ).mainId;
  const screenContent = DEMO_SHARED_NOTES.map((note) => (
    <div key={note.text} data-recording-note="" data-tone={note.tone}>
      {note.text}
    </div>
  ));

  return (
    <RecordingLayoutView
      people={layoutPeople}
      mainSpeakerId={speakerId}
      startedAt={startedAt}
      zoneName={DEMO_RECORDING_ROOM.zoneName}
      screenContent={screenContent}
      screenMode="fixture"
    />
  );
}
