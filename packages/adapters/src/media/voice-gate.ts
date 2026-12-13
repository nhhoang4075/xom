export const VOICE_LEVEL_THRESHOLD = 0.02;
export const VOICE_HOLD_MS = 300;

export interface VoiceGate {
  update(level: number, nowMs: number): boolean;
  reset(): void;
  readonly speaking: boolean;
}

export function createVoiceGate(threshold = VOICE_LEVEL_THRESHOLD, holdMs = VOICE_HOLD_MS): VoiceGate {
  let lastLoudMs = Number.NEGATIVE_INFINITY;
  let speaking = false;
  return {
    update(level, nowMs) {
      if (level >= threshold) lastLoudMs = nowMs;
      speaking = nowMs - lastLoudMs <= holdMs;
      return speaking;
    },
    reset() {
      lastLoudMs = Number.NEGATIVE_INFINITY;
      speaking = false;
    },
    get speaking() {
      return speaking;
    },
  };
}

export function rmsLevel(samples: Uint8Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (const sample of samples) {
    const centred = (sample - 128) / 128;
    sum += centred * centred;
  }
  return Math.sqrt(sum / samples.length);
}
