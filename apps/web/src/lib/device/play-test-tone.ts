export function canChooseSpeaker(): boolean {
  return typeof HTMLMediaElement !== "undefined" && "setSinkId" in HTMLMediaElement.prototype;
}

export async function playTestTone(speakerDeviceId: string | null): Promise<void> {
  const context = new AudioContext();
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  const destination = context.createMediaStreamDestination();
  oscillator.frequency.value = 523;
  gain.gain.setValueAtTime(0.0001, context.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.25, context.currentTime + 0.05);
  gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.6);
  oscillator.connect(gain).connect(destination);
  const audio = new Audio();
  audio.srcObject = destination.stream;
  if (speakerDeviceId && canChooseSpeaker()) await audio.setSinkId(speakerDeviceId).catch(() => {});
  oscillator.start();
  oscillator.stop(context.currentTime + 0.65);
  await audio.play();
  oscillator.onended = () => {
    audio.srcObject = null;
    void context.close();
  };
}
