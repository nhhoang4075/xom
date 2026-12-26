"use client";

import { radioPlayhead } from "@xom/core/rules/radio-playlist";
import type { RadioControl, RadioPlaylist, RadioTrackStream, Space } from "@xom/protocol";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDeviceSettings } from "#src/hooks/use-device-settings.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { supportsDiscAac } from "#src/lib/media/play-disc.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
import {
  pauseWithoutRadioPlaylist,
  radioDrift,
  radioGain,
  retryRadioPlaylist,
} from "#src/lib/world/radio-playback.ts";
import { stationTracks } from "#src/lib/world/radio-stations.ts";
import styles from "./coffee-radio.module.css";
import { RadioPlaylistControls } from "./radio-playlist-controls.tsx";

type PlaybackTrack = { key: string; file: string | null; duration: number };
type LoadedRadioPlaylist = {
  spaceId: string;
  latest: RadioPlaylist;
  previous?: RadioPlaylist;
};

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
  const [progress, setProgress] = useState<{ trackId: string | null; elapsedMs: number }>({
    trackId: null,
    elapsedMs: 0,
  });
  const [loaded, setLoaded] = useState<LoadedRadioPlaylist | null>(null);
  const [playlistError, setPlaylistError] = useState(false);
  const sequence = useRef(0);
  const autoRefreshKey = useRef<string | null>(null);
  const loadedRef = useRef(loaded);
  const signed = useRef(new Map<string, RadioTrackStream>());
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
  const context = useRef({ spaceId, itemId, canRead, revision });
  context.current = { spaceId, itemId, canRead, revision };
  loadedRef.current = loaded;
  const sameSpacePlaylist = canRead && loaded?.spaceId === spaceId ? loaded : null;
  const playlistForRevision =
    revision === undefined
      ? undefined
      : [sameSpacePlaylist?.latest, sameSpacePlaylist?.previous].find(
          (candidate) => candidate?.playlistRevision === revision,
        );
  const playbackPlaylist = revision === undefined ? null : (playlistForRevision ?? null);
  const hasCurrentPlaylist =
    revision === undefined ? sameSpacePlaylist !== null : playlistForRevision !== undefined;
  const acceptPlaylist = useCallback(
    (data: RadioPlaylist, expectedRevision: string | undefined) => {
      const current = context.current;
      if (!current.canRead || current.spaceId !== spaceId || current.itemId !== itemId) return;
      if (expectedRevision !== current.revision && data.playlistRevision !== current.revision) return;

      sequence.current++;
      setLoaded((previous) => {
        const candidates: RadioPlaylist[] =
          previous?.spaceId === current.spaceId
            ? [previous.latest, ...(previous.previous ? [previous.previous] : [])]
            : [];
        const retained =
          candidates.find(
            (candidate) =>
              candidate.playlistRevision === current.revision &&
              candidate.playlistRevision !== data.playlistRevision,
          ) ?? candidates.find((candidate) => candidate.playlistRevision !== data.playlistRevision);
        return {
          spaceId: current.spaceId,
          latest: data,
          ...(retained ? { previous: retained } : {}),
        };
      });
      setPlaylistError(false);
    },
    [itemId, spaceId],
  );
  const refresh = useCallback(async () => {
    const requested = context.current;
    if (!requested.canRead || !requested.itemId) return false;
    const request = ++sequence.current;
    try {
      const data = await api.radioPlaylist(requested.spaceId);
      const current = context.current;
      if (
        request === sequence.current &&
        current.canRead &&
        current.spaceId === requested.spaceId &&
        current.itemId === requested.itemId &&
        (requested.revision === current.revision || data.playlistRevision === current.revision)
      ) {
        acceptPlaylist(data, requested.revision);
        const currentLoaded = loadedRef.current?.spaceId === current.spaceId ? loadedRef.current : null;
        const hasCurrentSnapshot =
          current.revision === undefined ||
          [currentLoaded?.latest, currentLoaded?.previous].some(
            (candidate) => candidate?.playlistRevision === current.revision,
          );
        if (
          current.revision !== undefined &&
          data.playlistRevision !== current.revision &&
          !hasCurrentSnapshot
        )
          setPlaylistError(true);
        return (
          current.revision === undefined || data.playlistRevision === current.revision || hasCurrentSnapshot
        );
      }
    } catch {
      const current = context.current;
      if (
        request === sequence.current &&
        current.canRead &&
        current.spaceId === requested.spaceId &&
        current.itemId === requested.itemId &&
        requested.revision === current.revision
      )
        setPlaylistError(true);
    }
    return false;
  }, [acceptPlaylist]);

  useEffect(() => {
    if (!connected || !canRead || !itemId || (revision === undefined && !open) || hasCurrentPlaylist) return;
    const key = `${spaceId}:${itemId}:${revision ?? "none"}:${open}`;
    if (autoRefreshKey.current === key) return;
    autoRefreshKey.current = key;
    const cancelRetry = retryRadioPlaylist(refresh);
    return () => {
      cancelRetry();
      sequence.current++;
      if (autoRefreshKey.current === key) autoRefreshKey.current = null;
    };
  }, [connected, canRead, hasCurrentPlaylist, itemId, open, refresh, revision, spaceId]);

  const tracks = useMemo<PlaybackTrack[]>(() => {
    const bundled = stationKey === null ? [] : stationTracks(stationKey);
    const staticTracks = bundled.map((track) => ({
      key: track.key,
      file: track.file,
      duration: track.durationSeconds,
    }));
    if (!canRead) return [];
    if (revision === undefined) return staticTracks;
    if (!playbackPlaylist) return [];
    return playbackPlaylist.items.flatMap<PlaybackTrack>((track) => {
      if (track.kind === "built_in") return staticTracks;
      return [{ key: track.trackId, file: null, duration: track.durationMs / 1000 }];
    });
  }, [canRead, playbackPlaylist, revision, stationKey]);
  const timeline = useMemo(
    () => tracks.map((track) => ({ key: track.key, durationMs: Math.round(track.duration * 1000) })),
    [tracks],
  );
  const displayNow = model.clock.hasOffset ? model.clock.serverNow(performance.now()) : null;
  const position =
    startedAt === null ||
    (revision !== undefined && playbackPlaylist === null) ||
    displayNow === null ||
    (endsAt !== undefined && displayNow >= endsAt)
      ? null
      : radioPlayhead(timeline, startedAt, displayNow, repeatIndex);
  const currentTrackId = position?.track.key ?? (startedAt === null ? null : progress.trackId);
  const currentElapsedMs = position
    ? Math.floor(position.offsetMs)
    : startedAt === null
      ? 0
      : progress.elapsedMs;
  const latestHasCurrentTrack =
    currentTrackId !== null &&
    sameSpacePlaylist?.latest.items.some((track) => track.trackId === currentTrackId);
  const displayPlaylist = sameSpacePlaylist
    ? playlistForRevision &&
      sameSpacePlaylist.latest.playlistRevision !== revision &&
      currentTrackId !== null &&
      !latestHasCurrentTrack
      ? playlistForRevision
      : sameSpacePlaylist.latest
    : null;
  const playlistReady = revision === undefined || displayPlaylist?.playlistRevision === revision;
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

  const playbackKey = startedAt === null ? "" : String(startedAt);
  const lastPlaying = useRef(startedAt !== null);
  useEffect(() => {
    const playing = startedAt !== null;
    if (lastPlaying.current === playing) return;
    lastPlaying.current = playing;
    setFailedTrack(null);
    setBlocked(false);
    if (!playing) setProgress({ trackId: null, elapsedMs: 0 });
  }, [startedAt]);

  const mounted = startedAt !== null && canRead;
  useEffect(() => {
    if (!mounted) return;
    const player = audio.current;
    return () => player?.pause();
  }, [mounted]);

  const handlePlaylistChange = useCallback(
    (data?: RadioPlaylist, expectedRevision?: string) => {
      if (data) acceptPlaylist(data, expectedRevision);
      else void refresh();
    },
    [acceptPlaylist, refresh],
  );

  useEffect(() => {
    const player = audio.current;
    if (!player || !item || startedAt === null) return;
    const avatar = model.self;
    const inZone = avatar !== undefined && avatar.zoneId === item.zoneId;
    const volume = radioGain(inZone, sourceVolume, settings.masterVolume, settings.radioVolume);
    setAudible(volume > 0);
    player.muted = volume === 0;
    player.volume = volume;
    if (volume === 0) player.pause();
    if (pauseWithoutRadioPlaylist(player, revision, playbackPlaylist !== null)) {
      setAudible(false);
      return;
    }
    if (tracks.length === 0) {
      player.pause();
      return;
    }
    let active = true;
    let align = player.dataset.anchor !== playbackKey;
    const update = () => {
      const currentAvatar = model.self;
      const currentlyInZone = currentAvatar !== undefined && currentAvatar.zoneId === item.zoneId;
      const currentVolume = radioGain(
        currentlyInZone,
        sourceVolume,
        settings.masterVolume,
        settings.radioVolume,
      );
      setAudible(currentVolume > 0);
      player.muted = currentVolume === 0;
      player.volume = currentVolume;
      const now = model.clock.hasOffset ? model.clock.serverNow(performance.now()) : null;
      const position =
        now === null || (endsAt !== undefined && now >= endsAt)
          ? null
          : radioPlayhead(timeline, startedAt, now, repeatIndex);
      const track = position ? tracks[position.index] : undefined;
      if (position && track)
        setProgress((previous) => {
          const elapsedMs = open ? Math.floor(position.offsetMs) : previous.elapsedMs;
          return previous.trackId === track.key && previous.elapsedMs === elapsedMs
            ? previous
            : { trackId: track.key, elapsedMs };
        });
      if (failedTrack && failedTrack !== track?.key) setFailedTrack(null);
      if (currentVolume === 0 || !position || !track || failedTrack === track.key) {
        player.pause();
        return;
      }
      player.dataset.track = track.key;
      const cacheKey = `${spaceId}:${track.key}`;
      const cached = signed.current.get(cacheKey);
      const aacUrl = cached?.aacUrl && supportsDiscAac(player) ? cached.aacUrl : undefined;
      const file =
        track.file ??
        (cached && Date.parse(cached.expiresAt) > Date.now() + 20_000 ? (aacUrl ?? cached.url) : undefined);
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
        player.onerror = () => {
          if (player.dataset.file !== file) return;
          if (cached && file === aacUrl) {
            signed.current.set(cacheKey, { url: cached.url, expiresAt: cached.expiresAt });
          } else setFailedTrack(track.key);
        };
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
            if (
              !active ||
              player.dataset.file !== file ||
              (error instanceof Error && error.name === "AbortError")
            )
              return;
            if (cached && file === aacUrl && !(error instanceof Error && error.name === "NotAllowedError")) {
              signed.current.set(cacheKey, { url: cached.url, expiresAt: cached.expiresAt });
              return;
            }
            setBlocked(true);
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
    settings.masterVolume,
    sourceVolume,
    startedAt,
    spaceId,
    tracks,
    revision,
    playbackPlaylist,
    timeline,
  ]);

  return (
    <>
      {mounted ? (
        <audio ref={audio} preload="auto" onLoadStart={() => setFailedTrack(null)}>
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
          playlist={displayPlaylist}
          worldRevision={revision}
          currentTrackId={currentTrackId}
          onClose={onClose}
          onChange={handlePlaylistChange}
          playlistError={playlistError}
          canManage={canManage}
          playing={state.playing}
          elapsedMs={currentElapsedMs}
          playlistReady={playlistReady}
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
