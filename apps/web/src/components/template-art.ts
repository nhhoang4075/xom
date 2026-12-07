import type { MapArtProps } from "./map-art.tsx";

type Art = Pick<MapArtProps, "rooms" | "people">;

export const TEMPLATE_ART = {
  team_office: {
    rooms: [
      [4, 50, 92, 44, "cream"],
      [4, 6, 26, 38, "blue"],
      [33, 6, 20, 38, "blue"],
      [56, 6, 18, 38, "violet"],
      [77, 6, 19, 38, "gold"],
    ],
    people: [
      [20, 66, "accent"],
      [46, 72, "red"],
      [14, 20, "green"],
      [66, 24, "violet"],
    ],
  },
  club_house: {
    rooms: [
      [4, 6, 46, 56, "rose"],
      [53, 6, 43, 26, "blue"],
      [53, 36, 43, 26, "blue"],
      [4, 66, 92, 28, "gold"],
    ],
    people: [
      [22, 30, "red"],
      [34, 38, "accent"],
      [70, 16, "green"],
      [40, 78, "violet"],
    ],
  },
  class_hall: {
    rooms: [
      [4, 6, 40, 32, "blue"],
      [47, 6, 22, 32, "green"],
      [72, 6, 24, 32, "green"],
      [4, 42, 92, 16, "cream"],
      [4, 62, 24, 32, "green"],
      [31, 62, 32, 32, "violet"],
      [66, 62, 30, 32, "aqua"],
    ],
    people: [
      [22, 18, "accent"],
      [54, 48, "red"],
      [44, 72, "green"],
    ],
  },
  cozy_house: {
    rooms: [
      [4, 6, 56, 52, "cream"],
      [63, 6, 33, 24, "gold"],
      [63, 34, 33, 24, "green"],
      [4, 62, 92, 32, "aqua"],
    ],
    people: [
      [24, 30, "red"],
      [40, 40, "accent"],
      [76, 14, "violet"],
      [30, 74, "green"],
    ],
  },
} satisfies Record<string, Art>;
