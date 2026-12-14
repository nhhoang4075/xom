"use client";

import { radioPlayhead } from "@xom/core/rules/radio-playlist";
import type { RadioControl, RadioPlaylist, Space } from "@xom/protocol";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDeviceSettings } from "#src/hooks/use-device-settings.ts";
import { api } from "#src/lib/api/endpoints.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
import { radioDrift, radioGain } from "#src/lib/world/radio-playback.ts";
import { stationTracks } from "#src/lib/world/radio-stations.ts";
import styles from "./coffee-radio.module.css";
import { RadioPlaylistControls } from "./radio-playlist-controls.tsx";

type PlaybackTrack = { key: string; file: string | null; duration: number };

export function CoffeeRadio({
  model,
  connected,
  spaceId,
  role,
  open,
  pending,
  onClose,
  sendRadio,
}: {
  open: boolean;
  pending: boolean;
  onClose: () => void;
  sendRadio: (control?: RadioControl) => void;
  model: WorldModel;
  connected: boolean;
  spaceId: string;
  role: Space["myRole"];
}) {
  const [settings, patchSettings] = useDeviceSettings();
  const [blocked, setBlocked] = useState(false);
  const [failedTrack, setFailedTrack] = useState<string | null>(null);
  const [audible, setAudible] = useState(false);
  const [progress, setProgress] = useState({ index: 0, elapsedMs: 0 });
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
  const repeatIndex = state?.function === "radio" ? state.repeatIndex : undefined;
  const endsAt = state?.function === "radio" ? state.endsAt : undefined;
  const canRead = role === "owner" || role === "admin" || role === "member";
  const canManage = role === "owner" || role === "admin";
  const playlist =
    canRead && loaded?.spaceId === spaceId && loaded.data.playlistRevision === revision ? loaded.data : null;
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
    if (revision === undefined && !open) return;
    if (playlist) return;
    void refresh();
    return () => {
      sequence.current++;
    };
  }, [open, refresh, revision, playlist]);

  const tracks = useMemo<PlaybackTrack[]>(() => {
    const bundled = stationKey === null ? [] : stationTracks(stationKey);
    const staticTracks = bundled.map((track) => ({
      key: track.key,
      file: track.file,
      duration: track.durationSeconds,
    }));
    if (!canRead) return [];
    if (revision === undefined) return staticTracks;
    if (!playlist || playlist.playlistRevision !== revision) return [];
    return playlist.items.flatMap<PlaybackTrack>((track) => {
      if (track.kind === "built_in") return staticTracks;
      return [{ key: track.trackId, file: null, duration: track.durationMs / 1000 }];
    });
  }, [canRead, playlist, revision, stationKey]);
  const sourceVolume = state?.function === "radio" ? state.volume : 0;

  useEffect(() => {
    if (!open) return;
    const check = () => {
      if (
        !connected ||
        !canRead ||
        !model.nearbyInteractables(Date.now()).some((n) => n.interactable.function === "radio")
      )
        onClose();
    };
    check();
    const timer = setInterval(check, 250);
    return () => clearInterval(timer);
  }, [open, connected, canRead, model, onClose]);

  const playbackKey = `${startedAt}:${revision}`;
  const lastPlayback = useRef(playbackKey);
  useEffect(() => {
    if (lastPlayback.current === playbackKey) return;
    lastPlayback.current = playbackKey;
    setFailedTrack(null);
    setBlocked(false);
    setProgress({ index: 0, elapsedMs: 0 });
  }, [playbackKey]);

  const mounted = startedAt !== null && canRead;
  useEffect(() => {
    if (!mounted) return;
    const player = audio.current;
    return () => player?.pause();
  }, [mounted]);

  useEffect(() => {
    const player = audio.current;
    const timeline = tracks.map((track) => ({
      key: track.key,
      durationMs: Math.round(track.duration * 1000),
    }));
    if (!player || !item || startedAt === null) return;
    if (tracks.length === 0) {
      player.pause();
      return;
    }
    let active = true;
    let align = player.dataset.anchor !== playbackKey;
    const update = () => {
      const avatar = model.self;
      const inZone = avatar !== undefined && avatar.zoneId === item.zoneId;
      const volume = radioGain(inZone, sourceVolume, settings.volume, settings.radioVolume);
      setAudible(volume > 0);
      player.muted = volume === 0;
      player.volume = volume;
      const now = model.clock.hasOffset ? model.clock.serverNow(performance.now()) : null;
      const position =
        now === null || (endsAt !== undefined && now >= endsAt)
          ? null
          : radioPlayhead(timeline, startedAt, now, repeatIndex);
      const track = position ? tracks[position.index] : undefined;
      if (open && position) setProgress({ index: position.index, elapsedMs: Math.floor(position.offsetMs) });
      if (failedTrack && failedTrack !== track?.key) setFailedTrack(null);
      if (volume === 0 || !position || !track || failedTrack === track.key) {
        player.pause();
        return;
      }
      player.dataset.track = track.key;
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
              if (active && player.dataset.track === track.key) setFailedTrack(track.key);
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
        align = true;
      }
      const target = position.offsetMs / 1000;
      if (align || player.paused || radioDrift(player.currentTime, target, track.duration) > 0.25) {
        player.currentTime = target;
        player.dataset.anchor = playbackKey;
        align = false;
      }
      if (player.paused && !blocked && !playPending.current) {
        playPending.current = true;
        void player
          .play()
          .catch((error: unknown) => {
            if (active && !(error instanceof DOMException && error.name === "AbortError")) setBlocked(true);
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
    open,
    repeatIndex,
    playbackKey,
    endsAt,
    blocked,
    failedTrack,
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
      {mounted ? (
        <audio
          ref={audio}
          preload="auto"
          onLoadStart={() => setFailedTrack(null)}
          onError={(event) => setFailedTrack(event.currentTarget.dataset.track ?? null)}
        >
          <track kind="captions" src="/audio/radio-captions.vtt" srcLang="vi" label="Tiếng Việt" />
        </audio>
      ) : null}
      {startedAt !== null && audible && blocked && !failedTrack ? (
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
      {startedAt !== null && audible && failedTrack ? (
        <button
          type="button"
          className={styles.enable}
          onClick={() => {
            signed.current.clear();
            if (audio.current) delete audio.current.dataset.file;
            setFailedTrack(null);
          }}
        >
          Thử tải nhạc lại
        </button>
      ) : null}
      {connected && canRead && open && state?.function === "radio" && (
        <RadioPlaylistControls
          spaceId={spaceId}
          playlist={playlist}
          onClose={onClose}
          onChange={refresh}
          playlistError={playlistError}
          canManage={canManage}
          playing={state.playing}
          index={progress.index}
          elapsedMs={progress.elapsedMs}
          repeatMode={state.repeatMode ?? "all"}
          volume={settings.radioVolume}
          pending={pending}
          onVolume={(radioVolume) => patchSettings({ radioVolume })}
          onToggle={() => sendRadio()}
          onControl={sendRadio}
        />
      )}
    </>
  );
}
