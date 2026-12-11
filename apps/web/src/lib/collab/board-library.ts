import type { LibraryItems } from "@excalidraw/excalidraw/types";
import charts from "./library/charts.json";
import softwareArchitecture from "./library/software-architecture.json";
import stickFigures from "./library/stick-figures.json";

export function starterLibraryItems(): LibraryItems {
  return [...stickFigures, ...softwareArchitecture, ...charts] as unknown as LibraryItems;
}
