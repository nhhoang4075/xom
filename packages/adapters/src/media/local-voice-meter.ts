import { createVoiceGate, rmsLevel } from "#src/media/voice-gate.ts";

const TICK_MS = 50;

export class LocalVoiceMeter {
  private readonly gate = createVoiceGate();
  private context: AudioContext | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly onChange: () => void) {}

  get speaking(): boolean {
    return this.gate.speaking;
  }

  start(track: MediaStreamTrack): void {
    this.stop();
    if (typeof AudioContext === "undefined") return;
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    context.createMediaStreamSource(new MediaStream([track])).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    this.context = context;
    this.timer = setInterval(() => {
      analyser.getByteTimeDomainData(samples);
      const before = this.gate.speaking;
      this.gate.update(rmsLevel(samples), performance.now());
      if (this.gate.speaking !== before) this.onChange();
    }, TICK_MS);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    void this.context?.close();
    this.context = null;
    const was = this.gate.speaking;
    this.gate.reset();
    if (was) this.onChange();
  }
}
