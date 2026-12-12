"use client";

import { COFFEE_STATION, coffeeRadioDistance, coffeeRadioPosition, RADIO_AUDIBLE_PX } from "@xom/core/sim";
import type { WorldView } from "@xom/world-view";
import { Music, Radio } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";
import { useDeviceSettings } from "#src/hooks/use-device-settings.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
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
  const audio = useRef<HTMLAudioElement>(null);
  const marker = useRef<HTMLSpanElement>(null);
  const playPending = useRef(false);
  const item = model.coffeeRadio;
  const state = item?.state;
  const startedAt =
    connected && state?.function === "radio" && state.playing && state.stationKey === COFFEE_STATION
      ? state.startedAt
      : null;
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
        marker.current.style.transform = `translate(${(center.x - rect.x) * scale}px, ${(center.y - rect.y) * scale}px) translate(-50%, -50%)`;
        marker.current.hidden = !connected;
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
    const player = audio.current;
    if (!player || !item || startedAt === null || failed) return;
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
      const scale = Math.max(0, 1 - distance / RADIO_AUDIBLE_PX);
      const volume = scale * (sourceVolume / 100) * (settings.volume / 100) * (settings.radioVolume / 100);
      setAudible(volume > 0);
      player.muted = volume === 0;
      player.volume = volume;
      if (
        volume === 0 ||
        !model.clock.hasOffset ||
        !Number.isFinite(player.duration) ||
        player.duration <= 0
      ) {
        player.pause();
        return;
      }
      const elapsed = Math.max(0, (model.clock.serverNow(performance.now()) - startedAt) / 1000);
      const target = elapsed % player.duration;
      const gap = Math.abs(player.currentTime - target);
      if (player.paused || Math.min(gap, player.duration - gap) > 0.25) player.currentTime = target;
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
  }, [blocked, failed, item, model, settings.radioVolume, settings.volume, sourceVolume, startedAt]);

  return (
    <>
      {item ? (
        <span ref={marker} hidden className={styles.marker} title="Radio lofi" aria-hidden="true">
          {startedAt === null ? <Radio size={18} /> : <Music size={18} />}
        </span>
      ) : null}
      {startedAt !== null ? (
        <audio
          key={startedAt}
          ref={audio}
          src="/audio/coffee-lofi.m4a"
          loop
          preload="auto"
          onLoadStart={() => setFailed(false)}
          onError={() => setFailed(true)}
        >
          <track kind="captions" src="/audio/coffee-lofi.vtt" srcLang="vi" label="Tiếng Việt" />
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
      {startedAt !== null && audible && failed ? (
        <span className={styles.enable} role="status">
          Không tải được nhạc
        </span>
      ) : null}
    </>
  );
}
