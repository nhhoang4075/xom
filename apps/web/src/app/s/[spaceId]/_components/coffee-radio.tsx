"use client";

import { coffeeRadioDistance, coffeeRadioPosition, RADIO_INTERACTION_PX } from "@xom/core/sim";
import { TILE_PX } from "@xom/protocol/enums";
import type { WorldView } from "@xom/world-view";
import { Music, Radio } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";
import { useDeviceSettings } from "#src/hooks/use-device-settings.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
import { radioDrift, radioGain, radioPosition } from "#src/lib/world/radio-playback.ts";
import { stationTracks } from "#src/lib/world/radio-stations.ts";
import styles from "./coffee-radio.module.css";

export function CoffeeRadio({
  model,
  viewRef,
  connected,
}: {
  model: WorldModel;
  viewRef: RefObject<WorldView | null>;
  connected: boolean;
}) {
  const [settings] = useDeviceSettings();
  const [blocked, setBlocked] = useState(false);
  const [failed, setFailed] = useState(false);
  const [audible, setAudible] = useState(false);
  const [near, setNear] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const marker = useRef<HTMLSpanElement>(null);
  const ring = useRef<HTMLSpanElement>(null);
  const playPending = useRef(false);
  const item = model.coffeeRadio;
  const state = item?.state;
  const startedAt = connected && state?.function === "radio" && state.playing ? state.startedAt : null;
  const stationKey = state?.function === "radio" ? state.stationKey : null;
  const tracks = stationKey === null ? [] : stationTracks(stationKey);
  const playlist = tracks.map((track) => track.file).join("|");
  const empty = tracks.length === 0;
  const sourceVolume = state?.function === "radio" ? state.volume : 0;

  useEffect(() => {
    if (!item) return;
    const center = coffeeRadioPosition(item);
    if (!center) return;
    let raf = 0;
    const place = () => {
      const view = viewRef.current;
      const rect = view?.viewRect();
      if (marker.current && view && rect) {
        const scale = view.canvas.clientWidth / rect.width;
        const at = `translate(${(center.x - rect.x) * scale}px, ${(center.y - rect.y) * scale}px) translate(-50%, -50%)`;
        marker.current.style.transform = at;
        marker.current.style.setProperty("--radio-tile", `${TILE_PX * scale}px`);
        marker.current.hidden = !connected;
        if (ring.current) {
          ring.current.style.transform = at;
          ring.current.style.setProperty("--radio-reach", `${2 * RADIO_INTERACTION_PX * scale}px`);
        }
      }
      raf = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(raf);
  }, [connected, item, viewRef]);

  useEffect(() => {
    if (startedAt === null) return;
    const player = audio.current;
    return () => player?.pause();
  }, [startedAt]);

  useEffect(() => {
    if (!item) return;
    const timer = setInterval(() => {
      const avatar = model.self;
      const distance = avatar
        ? coffeeRadioDistance(item, {
            ...model.positionOf(avatar, Date.now()),
            zoneId: avatar.zoneId,
            elevation: model.elevationOf(avatar),
          })
        : Infinity;
      setNear(distance <= RADIO_INTERACTION_PX);
    }, 250);
    return () => clearInterval(timer);
  }, [item, model]);

  useEffect(() => {
    const player = audio.current;
    const files = playlist === "" ? [] : playlist.split("|");
    const durations = stationKey === null ? [] : stationTracks(stationKey).map((t) => t.durationSeconds);
    if (!player || !item || startedAt === null || failed || files.length === 0) return;
    let active = true;
    const update = () => {
      const avatar = model.self;
      const distance = avatar
        ? coffeeRadioDistance(item, {
            ...model.positionOf(avatar, Date.now()),
            zoneId: avatar.zoneId,
            elevation: model.elevationOf(avatar),
          })
        : Infinity;
      const volume = radioGain(distance, sourceVolume, settings.volume, settings.radioVolume);
      setAudible(volume > 0);
      player.muted = volume === 0;
      player.volume = volume;
      const position = model.clock.hasOffset
        ? radioPosition(model.clock.serverNow(performance.now()), startedAt, durations)
        : null;
      const file = position ? files[position.index] : undefined;
      if (volume === 0 || !position || file === undefined) {
        player.pause();
        return;
      }
      if (player.dataset.file !== file) {
        player.dataset.file = file;
        player.src = file;
      }
      const duration = durations[position.index] ?? 0;
      if (player.paused || radioDrift(player.currentTime, position.time, duration) > 0.25)
        player.currentTime = position.time;
      if (player.paused && !blocked && !playPending.current) {
        playPending.current = true;
        void player
          .play()
          .catch(() => {
            if (active) setBlocked(true);
          })
          .finally(() => {
            playPending.current = false;
          });
      }
    };
    update();
    const timer = setInterval(update, 150);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [
    blocked,
    failed,
    item,
    model,
    playlist,
    settings.radioVolume,
    settings.volume,
    sourceVolume,
    startedAt,
    stationKey,
  ]);

  return (
    <>
      {item ? (
        <span
          ref={ring}
          hidden={!connected || !near}
          className={styles.reach}
          data-radio-reach=""
          aria-hidden="true"
        />
      ) : null}
      {item ? (
        <span
          ref={marker}
          hidden
          className={styles.marker}
          data-playing={startedAt !== null || undefined}
          title="Radio lofi"
          aria-hidden="true"
        >
          {startedAt === null ? <Radio size={18} /> : <Music size={18} />}
        </span>
      ) : null}
      {startedAt !== null && !empty ? (
        <audio
          key={startedAt}
          ref={audio}
          preload="auto"
          onLoadStart={() => setFailed(false)}
          onError={() => setFailed(true)}
        >
          <track kind="captions" src="/audio/radio-captions.vtt" srcLang="vi" label="Tiếng Việt" />
        </audio>
      ) : null}
      {startedAt !== null && audible && blocked && !failed ? (
        <button
          type="button"
          className={styles.enable}
          onClick={() => {
            void audio.current
              ?.play()
              .then(() => setBlocked(false))
              .catch(() => setBlocked(true));
          }}
        >
          Bật âm thanh
        </button>
      ) : null}
      {startedAt !== null && near && empty ? (
        <span className={styles.enable} role="status">
          Radio chưa có bài nào
        </span>
      ) : null}
      {startedAt !== null && audible && failed ? (
        <span className={styles.enable} role="status">
          Không tải được nhạc
        </span>
      ) : null}
    </>
  );
}
