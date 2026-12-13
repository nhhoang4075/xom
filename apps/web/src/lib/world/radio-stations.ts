import { COFFEE_STATION } from "@xom/core/sim";

export interface RadioTrack {
  key: string;
  title: string;
  author: string;
  sourceUrl: string;
  durationSeconds: number;
  file: string | null;
}

export const RADIO_STATIONS: Readonly<Record<string, readonly RadioTrack[]>> = {
  [COFFEE_STATION]: [
    {
      key: "chill-lofi",
      title: "Chill Lofi",
      author: "ZephiraMusic",
      sourceUrl: "https://pixabay.com/music/lofi-chill-lofi-585360/",
      durationSeconds: 137,
      file: null,
    },
  ],
};

export function stationTracks(stationKey: string): RadioTrack[] {
  return (RADIO_STATIONS[stationKey] ?? []).filter((track) => track.file !== null);
}
