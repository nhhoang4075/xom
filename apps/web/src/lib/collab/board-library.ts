import type { LibraryItem, LibraryItems } from "@excalidraw/excalidraw/types";
import charts from "./library/charts.json";
import softwareArchitecture from "./library/software-architecture.json";
import stickFigures from "./library/stick-figures.json";

type Source = LibraryItem["elements"] | Pick<LibraryItem, "elements" | "name">;

function items(prefix: string, source: readonly unknown[]): LibraryItem[] {
  return (source as Source[]).map((entry, index) => {
    const named = Array.isArray(entry) ? undefined : (entry as Pick<LibraryItem, "elements" | "name">);
    return {
      id: `xom-${prefix}-${index}`,
      status: "unpublished",
      created: 0,
      elements: named ? named.elements : (entry as LibraryItem["elements"]),
      ...(named?.name ? { name: named.name } : {}),
    };
  });
}

const STARTERS: readonly LibraryItem[] = [
  ...items("stick-figures", stickFigures),
  ...items("software-architecture", softwareArchitecture),
  ...items("charts", charts),
];

export function withStarterItems(current: LibraryItems): LibraryItems {
  const have = new Set(current.map((item) => item.id));
  return [...current, ...STARTERS.filter((item) => !have.has(item.id))];
}
