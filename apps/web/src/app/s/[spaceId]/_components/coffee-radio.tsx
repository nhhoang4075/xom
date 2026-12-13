"use client";

import { COFFEE_STATION, coffeeRadioDistance, coffeeRadioPosition } from "@xom/core/sim";
import type { WorldView } from "@xom/world-view";
import { Music, Radio } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";
import { useDeviceSettings } from "#src/hooks/use-device-settings.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
import { radioDrift, radioErrorText, radioGain, radioOffset } from "#src/lib/world/radio-playback.ts";
import styles from "./coffee-radio.module.css";
import {
  COFFEE_RADIO_VIDEO_ID,
  createRadioPlayer,
  loadYouTubeApi,
  type YouTubePlayer,
  YT_BUFFERING,
  YT_PLAYING,
} from "./youtube-player.ts";

const SEEK_DRIFT_SECONDS = 1.5;
const AUTOPLAY_WAIT_MS = 2000;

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
  const [error, setError] = useState<number | "load" | null>(null);
  const [audible, setAudible] = useState(false);
  const [ready, setReady] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<YouTubePlayer | null>(null);
  const marker = useRef<HTMLSpanElement>(null);
  const playRequestedAt = useRef<number | null>(null);
  const item = model.coffeeRadio;
  const state = item?.state;
  const startedAt =
    connected && state?.function === "radio" && state.playing && state.stationKey === COFFEE_STATION
      ? state.startedAt
      : null;
  const sourceVolume = state?.function === "radio" ? state.volume : 0;
  const on = startedAt !== null;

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
    const videoId = COFFEE_RADIO_VIDEO_ID;
    const element = host.current;
    if (!on || !videoId || !element) return;
    let active = true;
    let created: YouTubePlayer | null = null;
    setError(null);
    setBlocked(false);
    loadYouTubeApi()
      .then((api) => {
        if (!active) return;
        created = createRadioPlayer(api, element, videoId, {
          onReady: () => {
            if (!active) return;
            player.current = created;
            setReady(true);
          },
          onError: (event) => {
            if (active) setError(event.data);
          },
        });
      })
      .catch(() => {
        if (active) setError("load");
      });
    return () => {
      active = false;
      created?.destroy();
      player.current = null;
      playRequestedAt.current = null;
      element.replaceChildren();
      setReady(false);
    };
  }, [on]);

  useEffect(() => {
    if (!item || startedAt === null) {
      setAudible(false);
      return;
    }
    const update = () => {
      const avatar = model.self;
      const distance = avatar
        ? coffeeRadioDistance(item, {
            ...model.positionOf(avatar, Date.now()),
            zoneId: avatar.zoneId,
            elevation: model.elevationOf(avatar),
          })
        : Infinity;
      const level = Math.round(
        radioGain(distance, sourceVolume, settings.volume, settings.radioVolume) * 100,
      );
      setAudible(level > 0);
      const yt = ready ? player.current : null;
      if (!yt || error !== null) return;
      const playerState = yt.getPlayerState();
      if (level === 0 || !model.clock.hasOffset) {
        if (playerState === YT_PLAYING || playerState === YT_BUFFERING) yt.pauseVideo();
        playRequestedAt.current = null;
        return;
      }
      yt.unMute();
      yt.setVolume(level);
      const duration = yt.getDuration();
      if (duration > 0) {
        const target = radioOffset(model.clock.serverNow(performance.now()), startedAt, duration);
        const moving = playerState === YT_PLAYING || playerState === YT_BUFFERING;
        if (
          !moving ||
          (playerState === YT_PLAYING &&
            radioDrift(yt.getCurrentTime(), target, duration) > SEEK_DRIFT_SECONDS)
        )
          yt.seekTo(target, true);
      }
      if (playerState === YT_PLAYING) {
        playRequestedAt.current = null;
        return;
      }
      if (blocked) return;
      const now = Date.now();
      if (playRequestedAt.current === null) {
        playRequestedAt.current = now;
        yt.playVideo();
      } else if (playerState !== YT_BUFFERING && now - playRequestedAt.current > AUTOPLAY_WAIT_MS) {
        setBlocked(true);
      }
    };
    update();
    const timer = setInterval(update, 250);
    return () => clearInterval(timer);
  }, [blocked, error, item, model, ready, settings.radioVolume, settings.volume, sourceVolume, startedAt]);

  const notice =
    !on || !audible
      ? null
      : !COFFEE_RADIO_VIDEO_ID
        ? "Link nhạc của radio không hợp lệ"
        : error !== null
          ? radioErrorText(error)
          : null;

  return (
    <>
      {item ? (
        <span ref={marker} hidden className={styles.marker} title="Radio lofi" aria-hidden="true">
          {startedAt === null ? <Radio size={18} /> : <Music size={18} />}
        </span>
      ) : null}
      <div
        ref={host}
        className={styles.player}
        hidden={!on || !audible || !COFFEE_RADIO_VIDEO_ID || error !== null}
      />
      {on && audible && blocked && error === null && COFFEE_RADIO_VIDEO_ID ? (
        <button
          type="button"
          className={styles.enable}
          onClick={() => {
            playRequestedAt.current = Date.now();
            player.current?.playVideo();
            setBlocked(false);
          }}
        >
          Bật âm thanh
        </button>
      ) : null}
      {notice ? (
        <span className={styles.enable} role="status">
          {notice}
        </span>
      ) : null}
    </>
  );
}
