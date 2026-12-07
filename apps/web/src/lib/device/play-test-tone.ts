export function canChooseSpeaker(): boolean {
  return typeof HTMLMediaElement !== "undefined" && "setSinkId" in HTMLMediaElement.prototype;
}

const NOTES = [523, 659, 784, 659, 523, 659, 784, 1047];
const NOTE_SECONDS = 0.4;

export async function playTestTone(speakerDeviceId: string | null): Promise<void> {
  const context = new AudioContext();
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  const destination = context.createMediaStreamDestination();
  const end = context.currentTime + NOTES.length * NOTE_SECONDS;
  gain.gain.setValueAtTime(0.0001, context.currentTime);
  NOTES.forEach((frequency, index) => {
    const start = context.currentTime + index * NOTE_SECONDS;
    oscillator.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.25, start + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + NOTE_SECONDS - 0.03);
  });
  oscillator.connect(gain).connect(destination);
  const audio = new Audio();
  audio.srcObject = destination.stream;
  if (speakerDeviceId && canChooseSpeaker()) await audio.setSinkId(speakerDeviceId).catch(() => {});
  oscillator.start();
  oscillator.stop(end);
  await audio.play();
  oscillator.onended = () => {
    audio.srcObject = null;
    void context.close();
  };
}
