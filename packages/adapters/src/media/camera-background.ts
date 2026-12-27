import {
  BackgroundProcessor,
  type BackgroundProcessorWrapper,
  type SwitchBackgroundProcessorOptions,
  supportsBackgroundProcessors,
} from "@livekit/track-processors";
import type { CameraBackground, CameraBackgroundStop } from "@xom/core/ports/media-client";
import { Track } from "livekit-client";
import { FrameRateWatch } from "#src/media/frame-rate-watch.ts";

const BLUR_RADIUS = { light: 10, strong: 25 } as const;
const FIRST_FRAME_TIMEOUT_MS = 15_000;
const CHECK_MS = 1_000;

export class CameraBackgroundError extends Error {
  constructor(
    readonly reason: CameraBackgroundStop,
    cause?: unknown,
  ) {
    super(`camera background ${reason}`, { cause });
  }
}

export function processorOptionsOf(background: CameraBackground): SwitchBackgroundProcessorOptions {
  return background.kind === "blur"
    ? { mode: "background-blur", blurRadius: BLUR_RADIUS[background.level] }
    : { mode: "virtual-background", imagePath: background.url };
}

async function checkImage(background: CameraBackground): Promise<void> {
  if (background.kind !== "image") return;
  const image = new Image();
  image.src = background.url;
  try {
    await image.decode();
  } catch (error) {
    throw new CameraBackgroundError("load_failed", error);
  }
}

export class CameraBackgroundEffect {
  readonly processor: BackgroundProcessorWrapper;
  private readonly watch = new FrameRateWatch();
  private readonly firstFrame = Promise.withResolvers<void>();
  private timer: ReturnType<typeof setInterval> | null = null;

  private constructor(
    background: CameraBackground,
    private readonly onTooSlow: () => void,
  ) {
    this.processor = BackgroundProcessor(
      {
        ...processorOptionsOf(background),
        onFrameProcessed: () => {
          this.watch.frame();
          this.firstFrame.resolve();
        },
      },
      `camera-background-${crypto.randomUUID()}`,
    );
  }

  static async create(background: CameraBackground, onTooSlow: () => void): Promise<CameraBackgroundEffect> {
    if (!supportsBackgroundProcessors()) throw new CameraBackgroundError("unsupported");
    await checkImage(background);
    return new CameraBackgroundEffect(background, onTooSlow);
  }

  async ready(): Promise<void> {
    const late = Promise.withResolvers<never>();
    const timeout = setTimeout(
      () => late.reject(new CameraBackgroundError("load_failed")),
      FIRST_FRAME_TIMEOUT_MS,
    );
    try {
      await Promise.race([this.firstFrame.promise, late.promise]);
    } finally {
      clearTimeout(timeout);
    }
    this.timer ??= setInterval(() => {
      const source = this.processor.source;
      const running =
        document.visibilityState === "visible" && source?.readyState === "live" && source.enabled;
      if (this.watch.check(performance.now(), running)) this.onTooSlow();
    }, CHECK_MS);
  }

  async switchTo(background: CameraBackground): Promise<void> {
    await checkImage(background);
    await this.processor.switchTo(processorOptionsOf(background));
  }

  close(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }
}

export function stopReasonOf(error: unknown): CameraBackgroundStop {
  return error instanceof CameraBackgroundError ? error.reason : "load_failed";
}

export interface CameraBackgroundPreview {
  stream: MediaStream;
  switchTo(background: CameraBackground): Promise<void>;
  stop(): Promise<void>;
}

export async function startCameraBackgroundPreview(
  source: MediaStream,
  background: CameraBackground,
  onTooSlow: () => void,
): Promise<CameraBackgroundPreview> {
  const [track] = source.getVideoTracks();
  if (!track) throw new CameraBackgroundError("load_failed");
  const effect = await CameraBackgroundEffect.create(background, onTooSlow);
  const element = document.createElement("video");
  element.muted = true;
  element.playsInline = true;
  element.srcObject = new MediaStream([track]);
  const stop = async () => {
    effect.close();
    element.srcObject = null;
    await effect.processor.destroy();
  };
  try {
    await element.play();
    await effect.processor.init({ kind: Track.Kind.Video, track, element });
    const processed = effect.processor.processedTrack;
    if (!processed) throw new CameraBackgroundError("load_failed");
    const stream = new MediaStream([processed]);
    await effect.ready();
    return { stream, switchTo: (next) => effect.switchTo(next), stop };
  } catch (error) {
    await stop().catch(() => {});
    throw error;
  }
}
