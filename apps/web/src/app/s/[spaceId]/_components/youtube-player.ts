import { youtubeVideoId } from "#src/lib/world/radio-playback.ts";

export const COFFEE_RADIO_VIDEO_ID = youtubeVideoId(process.env.NEXT_PUBLIC_COFFEE_RADIO_YOUTUBE_URL);

export const YT_PLAYING = 1;
export const YT_BUFFERING = 3;

export interface YouTubePlayer {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  setVolume(volume: number): void;
  unMute(): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  destroy(): void;
}

interface YouTubePlayerOptions {
  width: number;
  height: number;
  videoId: string;
  playerVars: Record<string, string | number>;
  events: {
    onReady?: () => void;
    onError?: (event: { data: number }) => void;
  };
}

interface YouTubeApi {
  Player: new (element: HTMLElement, options: YouTubePlayerOptions) => YouTubePlayer;
}

type YouTubeWindow = Window & { YT?: YouTubeApi; onYouTubeIframeAPIReady?: () => void };

let loading: Promise<YouTubeApi> | null = null;

export function loadYouTubeApi(): Promise<YouTubeApi> {
  const w = window as YouTubeWindow;
  if (w.YT?.Player) return Promise.resolve(w.YT);
  loading ??= new Promise<YouTubeApi>((resolve, reject) => {
    const previous = w.onYouTubeIframeAPIReady;
    w.onYouTubeIframeAPIReady = () => {
      previous?.();
      if (w.YT?.Player) resolve(w.YT);
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error("youtube iframe api did not load"));
    };
    document.head.append(script);
  });
  return loading;
}

export function createRadioPlayer(
  api: YouTubeApi,
  host: HTMLElement,
  videoId: string,
  events: YouTubePlayerOptions["events"],
): YouTubePlayer {
  const target = document.createElement("div");
  host.append(target);
  return new api.Player(target, {
    width: 200,
    height: 200,
    videoId,
    playerVars: {
      autoplay: 0,
      controls: 0,
      disablekb: 1,
      fs: 0,
      loop: 1,
      playlist: videoId,
      playsinline: 1,
      rel: 0,
      origin: window.location.origin,
    },
    events,
  });
}
