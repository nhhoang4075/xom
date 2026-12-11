import { convertToExcalidrawElements } from "@excalidraw/excalidraw";
import type { LibraryItems } from "@excalidraw/excalidraw/types";

type Skeleton = Parameters<typeof convertToExcalidrawElements>[0];

const STARTERS: { id: string; skeleton: Skeleton }[] = [
  {
    id: "xom-starter-note",
    skeleton: [
      {
        type: "rectangle",
        x: 0,
        y: 0,
        width: 220,
        height: 140,
        backgroundColor: "#ffec99",
        fillStyle: "solid",
        strokeColor: "#e8c200",
        roundness: { type: 3 },
        label: { text: "Ghi chú" },
      },
    ],
  },
  {
    id: "xom-starter-step",
    skeleton: [
      {
        type: "rectangle",
        x: 0,
        y: 0,
        width: 200,
        height: 80,
        backgroundColor: "#a5d8ff",
        fillStyle: "solid",
        strokeColor: "#1971c2",
        roundness: { type: 3 },
        label: { text: "Bước" },
      },
    ],
  },
  {
    id: "xom-starter-decision",
    skeleton: [
      {
        type: "diamond",
        x: 0,
        y: 0,
        width: 220,
        height: 120,
        backgroundColor: "#ffd8a8",
        fillStyle: "solid",
        strokeColor: "#e8590c",
        label: { text: "Có hay không?" },
      },
    ],
  },
  {
    id: "xom-starter-flow",
    skeleton: [
      {
        type: "rectangle",
        x: 0,
        y: 0,
        width: 160,
        height: 70,
        backgroundColor: "#a5d8ff",
        fillStyle: "solid",
        strokeColor: "#1971c2",
        roundness: { type: 3 },
        label: { text: "Bắt đầu" },
      },
      {
        type: "rectangle",
        x: 260,
        y: 0,
        width: 160,
        height: 70,
        backgroundColor: "#b2f2bb",
        fillStyle: "solid",
        strokeColor: "#2f9e44",
        roundness: { type: 3 },
        label: { text: "Xong" },
      },
      { type: "arrow", x: 160, y: 35, width: 100, height: 0, endArrowhead: "arrow" },
    ],
  },
  {
    id: "xom-starter-columns",
    skeleton: [
      {
        type: "rectangle",
        x: 0,
        y: 0,
        width: 180,
        height: 300,
        strokeColor: "#868e96",
        label: { text: "Cần làm" },
      },
      {
        type: "rectangle",
        x: 200,
        y: 0,
        width: 180,
        height: 300,
        strokeColor: "#868e96",
        label: { text: "Đang làm" },
      },
      {
        type: "rectangle",
        x: 400,
        y: 0,
        width: 180,
        height: 300,
        strokeColor: "#868e96",
        label: { text: "Xong" },
      },
    ],
  },
];

export function starterLibraryItems(): LibraryItems {
  const created = Date.now();
  return STARTERS.map(({ id, skeleton }) => ({
    id,
    status: "unpublished",
    created,
    elements: convertToExcalidrawElements(skeleton) as LibraryItems[number]["elements"],
  }));
}
