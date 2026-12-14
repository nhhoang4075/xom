import type { RadioDiscAudio } from "@xom/protocol";

export async function playDisc(
  audio: Pick<HTMLAudioElement, "canPlayType" | "src" | "play">,
  sources: ReturnType<typeof RadioDiscAudio.parse>,
  isCurrent: () => boolean,
) {
  if (sources.aacUrl && audio.canPlayType('audio/mp4; codecs="mp4a.40.2"')) {
    audio.src = sources.aacUrl;
    try {
      await audio.play();
      return;
    } catch (error) {
      if (!isCurrent()) return;
      if (error instanceof Error && error.name === "NotAllowedError") throw error;
    }
  }
  audio.src = sources.url;
  await audio.play();
}
