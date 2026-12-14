const NOTES = [
  { frequency: 784, peak: 0.35, offset: 0, seconds: 0.28 },
  { frequency: 1175, peak: 0.3, offset: 0.09, seconds: 0.4 },
] as const;
const ATTACK_SECONDS = 0.01;
const SILENT = 0.0001;

let context: AudioContext | null = null;

export function playPingSound(effectsVolume: number): void {
  if (typeof AudioContext === "undefined" || effectsVolume <= 0) return;
  const volume = Math.min(effectsVolume, 100) / 100;
  context ??= new AudioContext();
  const audio = context;
  if (audio.state === "suspended") void audio.resume().catch(() => {});
  for (const { frequency, peak, offset, seconds } of NOTES) {
    const start = audio.currentTime + offset;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(SILENT, start);
    gain.gain.exponentialRampToValueAtTime(peak * volume, start + ATTACK_SECONDS);
    gain.gain.exponentialRampToValueAtTime(SILENT, start + seconds);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(start + seconds + 0.02);
  }
}
