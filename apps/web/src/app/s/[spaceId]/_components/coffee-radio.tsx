"use client";

import { coffeeRadioDrawnReach, coffeeRadioReaches } from "@xom/core/sim";
import type { RadioPlaylist, Space } from "@xom/protocol";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDeviceSettings } from "#src/hooks/use-device-settings.ts";
import { api } from "#src/lib/api/endpoints.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
import { radioDrift, radioGain, radioPosition } from "#src/lib/world/radio-playback.ts";
import { stationTracks } from "#src/lib/world/radio-stations.ts";
import styles from "./coffee-radio.module.css";
import { RadioPlaylistControls } from "./radio-playlist-controls.tsx";

type PlaybackTrack = { key: string; file: string | null; duration: number };

export function CoffeeRadio({
  model,
  connected,
  spaceId,
  role,
}: {
  model: WorldModel;
  connected: boolean;
  spaceId: string;
  role: Space["myRole"];
}) {
  const [settings] = useDeviceSettings();
  const [blocked, setBlocked] = useState(false);
  const [failed, setFailed] = useState(false);
  const [audible, setAudible] = useState(false);
  const [near, setNear] = useState(false);
  const [managerOpen, setManagerOpen] = useState(false);
  const [loaded, setLoaded] = useState<{ spaceId: string; data: RadioPlaylist } | null>(null);
  const [playlistError, setPlaylistError] = useState(false);
  const sequence = useRef(0);
  const signed = useRef(new Map<string, { url: string; expiresAt: string }>());
  const pendingStreams = useRef(new Set<string>());
  const audio = useRef<HTMLAudioElement>(null);
  const playPending = useRef(false);
  const item = model.coffeeRadio;
  const state = item?.state;
  const startedAt = connected && state?.function === "radio" && state.playing ? state.startedAt : null;
  const stationKey = state?.function === "radio" ? state.stationKey : null;
  const revision = state?.function === "radio" ? state.playlistRevision : undefined;
  const itemId = item?.spaceItemId;
  const canRead = role === "owner" || role === "admin" || role === "member";
  const canManage = role === "owner" || role === "admin";
  const playlist = loaded?.spaceId === spaceId ? loaded.data : null;
  const refresh = useCallback(async () => {
    if (!canRead || !itemId) return;
    const request = ++sequence.current;
    try {
      const data = await api.radioPlaylist(spaceId);
      if (request === sequence.current) {
        setLoaded({ spaceId, data });
        setPlaylistError(false);
      }
    } catch {
      if (request === sequence.current) setPlaylistError(true);
    }
  }, [canRead, itemId, spaceId]);

  useEffect(() => {
    if (revision === undefined && !canManage) return;
    void refresh();
    return () => {
      sequence.current++;
    };
  }, [canManage, refresh, revision]);

  const tracks = useMemo<PlaybackTrack[]>(() => {
    const bundled = stationKey === null ? [] : stationTracks(stationKey);
    const staticTracks = bundled.map((track) => ({
      key: track.key,
      file: track.file,
      duration: track.durationSeconds,
    }));
    if (!canRead || revision === undefined) return staticTracks;
    if (!playlist || playlist.playlistRevision !== revision) return [];
    return playlist.items.flatMap<PlaybackTrack>((track) => {
      if (track.kind === "built_in") return staticTracks;
      return [{ key: track.trackId, file: null, duration: track.durationMs / 1000 }];
    });
  }, [canRead, playlist, revision, stationKey]);
  const empty = tracks.length === 0;
  const sourceVolume = state?.function === "radio" ? state.volume : 0;

  useEffect(() => {
    if (startedAt === null) return;
    const player = audio.current;
    return () => player?.pause();
  }, [startedAt]);

  useEffect(() => {
    if (!item) return;
    const timer = setInterval(() => {
      const avatar = model.self;
      setNear(
        avatar
          ? coffeeRadioReaches(
              item,
              {
                ...model.positionOf(avatar, Date.now()),
                zoneId: avatar.zoneId,
                elevation: model.elevationOf(avatar),
              },
              coffeeRadioDrawnReach(),
            )
          : false,
      );
    }, 250);
    return () => clearInterval(timer);
  }, [item, model]);

  useEffect(() => {
    const player = audio.current;
    const durations = tracks.map((track) => track.duration);
    if (!player || !item || startedAt === null || failed || tracks.length === 0) return;
    let active = true;
    const update = () => {
      const avatar = model.self;
      const inZone = avatar !== undefined && avatar.zoneId === item.zoneId;
      const volume = radioGain(inZone, sourceVolume, settings.volume, settings.radioVolume);
      setAudible(volume > 0);
      player.muted = volume === 0;
      player.volume = volume;
      const position = model.clock.hasOffset
        ? radioPosition(model.clock.serverNow(performance.now()), startedAt, durations)
        : null;
      const track = position ? tracks[position.index] : undefined;
      if (volume === 0 || !position || !track) {
        player.pause();
        return;
      }
      const cacheKey = `${spaceId}:${track.key}`;
      const cached = signed.current.get(cacheKey);
      const file =
        track.file ?? (cached && Date.parse(cached.expiresAt) > Date.now() + 20_000 ? cached.url : undefined);
      if (!file) {
        player.pause();
        if (!pendingStreams.current.has(cacheKey)) {
          pendingStreams.current.add(cacheKey);
          void api
            .radioTrackStream(track.key)
            .then((result) => {
              signed.current.set(cacheKey, result);
            })
            .catch(() => {
              if (active) setFailed(true);
            })
            .finally(() => {
              pendingStreams.current.delete(cacheKey);
            });
        }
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
    settings.radioVolume,
    settings.volume,
    sourceVolume,
    startedAt,
    spaceId,
    tracks,
  ]);

  return (
    <>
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
      {startedAt !== null && near && empty && !canManage ? (
        <span className={styles.enable} role="status">
          {playlistError ? "Không tải được danh sách phát" : "Đang tải danh sách phát…"}
        </span>
      ) : null}
      {startedAt !== null && audible && failed ? (
        <button
          type="button"
          className={styles.enable}
          onClick={() => {
            signed.current.clear();
            setFailed(false);
          }}
        >
          Thử tải nhạc lại
        </button>
      ) : null}
      {canManage && near && connected && !managerOpen ? (
        <button
          type="button"
          className={styles.manage}
          onClick={() => {
            setManagerOpen(true);
            void refresh();
          }}
        >
          Quản lý playlist
        </button>
      ) : null}
      {canManage && near && connected && managerOpen ? (
        <RadioPlaylistControls
          spaceId={spaceId}
          playlist={playlist}
          onClose={() => setManagerOpen(false)}
          onChange={() => void refresh()}
        />
      ) : null}
    </>
  );
}
