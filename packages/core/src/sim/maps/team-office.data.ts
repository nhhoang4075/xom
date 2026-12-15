import type { ColliderStates, CollisionShape, InteractTrigger } from "@xom/protocol/world";
import type { MapAreaData, MapStairs, MapZoneData, TemplateBuiltinItem, TileRect } from "#src/sim/map.ts";
import type { PlacedShape } from "#src/sim/shapes.ts";

export interface TeamOfficeWallKind {
  key: string;
  colliders: ColliderStates;
  cells: readonly (readonly [number, number])[];
}

export interface TeamOfficeItem {
  key: string;
  at: { x: number; y: number };
  colliders: ColliderStates;
  interact: readonly CollisionShape[];
  trigger?: InteractTrigger;
  doorKey?: string;
  elevation?: number;
  templateObjectKey?: string;
  tableTennisKey?: string;
}

export interface TeamOfficeSurface {
  elevation: number;
  shape: PlacedShape;
  solid: boolean;
}

export interface TeamOfficeDoorBinding {
  doorKey: string;
  areaKey: string | null;
  zoneKey: string | null;
}

export interface TeamOfficeData {
  mapKey: string;
  width: number;
  height: number;
  rows: readonly string[];
  zones: readonly Pick<MapZoneData, "mapKey" | "name" | "privacy" | "mode" | "rect">[];
  areas: readonly (Pick<MapAreaData, "areaKey"> & { bounds: TileRect; gates: readonly TileRect[] })[];
  spawns: readonly { tx: number; ty: number }[];
  hitbox: { w: number; h: number };
  walls: readonly TeamOfficeWallKind[];
  items: readonly TeamOfficeItem[];
  builtinItems: readonly TemplateBuiltinItem[];
  doors: readonly TeamOfficeDoorBinding[];
  surfaces?: readonly TeamOfficeSurface[];
  stairs?: readonly MapStairs[];
}

export const TEAM_OFFICE_DATA: TeamOfficeData = {
  mapKey: "team_office",
  width: 60,
  height: 35,
  rows: [
    "###########################...............##################",
    "###########################...............##################",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
    "............................................................",
  ],
  zones: [
    {
      mapKey: "meeting-a",
      name: "Phòng họp A",
      privacy: "open",
      mode: "talk",
      rect: {
        tx: 1,
        ty: 4,
        tw: 13,
        th: 10,
      },
    },
    {
      mapKey: "meeting-b",
      name: "Phòng họp B",
      privacy: "open",
      mode: "talk",
      rect: {
        tx: 15,
        ty: 4,
        tw: 10,
        th: 10,
      },
    },
    {
      mapKey: "focus",
      name: "Góc yên lặng",
      privacy: "open",
      mode: "quiet",
      rect: {
        tx: 18,
        ty: 23,
        tw: 23,
        th: 11,
      },
    },
    {
      mapKey: "pantry",
      name: "Góc cà phê",
      privacy: "open",
      mode: "talk",
      rect: {
        tx: 1,
        ty: 23,
        tw: 16,
        th: 11,
      },
    },
    {
      mapKey: "garden",
      name: "Vườn thư giãn",
      privacy: "open",
      mode: "talk",
      rect: {
        tx: 42,
        ty: 18,
        tw: 17,
        th: 16,
      },
    },
    {
      mapKey: "event-hall",
      name: "Phòng sự kiện",
      privacy: "open",
      mode: "stage",
      rect: {
        tx: 44,
        ty: 4,
        tw: 15,
        th: 13,
      },
    },
  ],
  areas: [
    {
      areaKey: "garden",
      bounds: {
        tx: 42,
        ty: 17,
        tw: 17,
        th: 17,
      },
      gates: [
        {
          tx: 41,
          ty: 18,
          tw: 1,
          th: 3,
        },
      ],
    },
    {
      areaKey: "event-hall",
      bounds: {
        tx: 44,
        ty: 3,
        tw: 15,
        th: 13,
      },
      gates: [
        {
          tx: 43,
          ty: 13,
          tw: 1,
          th: 3,
        },
      ],
    },
  ],
  spawns: [
    {
      tx: 18,
      ty: 16,
    },
    {
      tx: 21,
      ty: 16,
    },
    {
      tx: 24,
      ty: 16,
    },
  ],
  hitbox: {
    w: 26,
    h: 14,
    speed: 160,
  },
  walls: [
    {
      key: "wall_5a1ff985h16",
      colliders: {
        default: [
          {
            type: "rect",
            x: 18,
            y: -32,
            w: 14,
            h: 64,
          },
        ],
      },
      cells: [
        [864, 32],
        [864, 64],
        [0, 128],
        [0, 160],
        [0, 192],
        [0, 224],
        [0, 256],
        [0, 288],
        [0, 320],
        [0, 352],
        [0, 384],
        [0, 416],
        [0, 448],
        [0, 480],
        [0, 512],
        [0, 544],
        [0, 576],
        [0, 608],
        [0, 640],
        [0, 672],
        [0, 704],
        [0, 736],
        [0, 768],
        [0, 800],
        [0, 832],
        [0, 864],
        [0, 896],
        [0, 928],
        [0, 960],
        [0, 992],
        [0, 1024],
        [0, 1056],
        [0, 1088],
      ],
    },
    {
      key: "wall_e7280ca5h48",
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: -30,
            w: 32,
            h: 62,
          },
        ],
      },
      cells: [
        [896, 32],
        [928, 32],
        [960, 32],
        [992, 32],
        [1024, 32],
        [1056, 32],
        [1216, 32],
        [1248, 32],
        [1280, 32],
      ],
    },
    {
      key: "wall_82c4911dh48",
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: -30,
            w: 32,
            h: 62,
          },
        ],
      },
      cells: [[1088, 32]],
    },
    {
      key: "wall_acf08dc1h48",
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: -30,
            w: 32,
            h: 62,
          },
        ],
      },
      cells: [[1184, 32]],
    },
    {
      key: "wall_93964e85h16",
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: -32,
            w: 12,
            h: 64,
          },
        ],
      },
      cells: [
        [1312, 32],
        [1312, 64],
        [1888, 96],
        [1888, 128],
        [1888, 160],
        [1888, 192],
        [1888, 224],
        [1888, 256],
        [1888, 288],
        [1888, 320],
        [1888, 352],
        [1888, 384],
        [1888, 416],
        [1888, 448],
        [1888, 480],
        [1888, 512],
        [1888, 544],
        [1888, 576],
        [1888, 608],
        [1888, 640],
        [1888, 672],
        [1888, 704],
        [1888, 736],
        [1888, 768],
        [1888, 800],
        [1888, 832],
        [1888, 864],
        [1888, 896],
        [1888, 928],
        [1888, 960],
        [1888, 992],
        [1888, 1024],
        [1888, 1056],
        [1888, 1088],
      ],
    },
    {
      key: "wall_f8fcb2b1h16",
      colliders: {
        default: [],
      },
      cells: [[0, 96]],
    },
    {
      key: "wall_8b469e0dh32",
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: -30,
            w: 32,
            h: 30,
          },
        ],
      },
      cells: [
        [32, 96],
        [64, 96],
        [96, 96],
        [128, 96],
        [160, 96],
        [192, 96],
        [224, 96],
        [256, 96],
        [288, 96],
        [320, 96],
        [352, 96],
        [384, 96],
        [416, 96],
      ],
    },
    {
      key: "wall_aae0a191h16",
      colliders: {
        default: [],
      },
      cells: [
        [448, 96],
        [800, 96],
      ],
    },
    {
      key: "wall_afb76173h32",
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: -30,
            w: 32,
            h: 30,
          },
        ],
      },
      cells: [
        [480, 96],
        [512, 96],
        [544, 96],
        [576, 96],
        [608, 96],
        [640, 96],
        [672, 96],
        [704, 96],
        [736, 96],
        [768, 96],
      ],
    },
    {
      key: "wall_31426aa5h32",
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: -30,
            w: 32,
            h: 30,
          },
        ],
      },
      cells: [
        [832, 96],
        [1344, 96],
        [32, 448],
        [64, 448],
        [96, 448],
        [128, 448],
        [288, 448],
        [320, 448],
        [352, 448],
        [384, 448],
        [416, 448],
        [448, 448],
        [480, 448],
        [512, 448],
        [544, 448],
        [704, 448],
        [736, 448],
        [768, 448],
        [1344, 544],
        [1376, 544],
        [1408, 544],
        [1440, 544],
        [1472, 544],
        [1504, 544],
        [1536, 544],
        [1568, 544],
        [1600, 544],
        [1632, 544],
        [1664, 544],
        [1696, 544],
        [1728, 544],
        [1760, 544],
        [1792, 544],
        [1824, 544],
        [1856, 544],
      ],
    },
    {
      key: "wall_db626dfdh32",
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: -30,
            w: 32,
            h: 30,
          },
        ],
      },
      cells: [
        [864, 96],
        [160, 448],
        [576, 448],
        [800, 448],
      ],
    },
    {
      key: "wall_16d16aa1h32",
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: -30,
            w: 32,
            h: 30,
          },
        ],
      },
      cells: [
        [1312, 96],
        [256, 448],
        [672, 448],
      ],
    },
    {
      key: "wall_7fd07139h16",
      colliders: {
        default: [],
      },
      cells: [[1376, 96]],
    },
    {
      key: "wall_e26a81a5h48",
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: -30,
            w: 32,
            h: 62,
          },
        ],
      },
      cells: [
        [1408, 96],
        [1440, 96],
        [1472, 96],
        [1504, 96],
        [1536, 96],
        [1568, 96],
        [1600, 96],
        [1632, 96],
        [1664, 96],
        [1696, 96],
        [1728, 96],
        [1760, 96],
        [1792, 96],
        [1824, 96],
        [1856, 96],
      ],
    },
    {
      key: "wall_46a68e85h16",
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: -32,
            w: 32,
            h: 64,
          },
        ],
      },
      cells: [
        [448, 128],
        [800, 128],
        [1376, 128],
        [448, 160],
        [800, 160],
        [1376, 160],
        [448, 192],
        [800, 192],
        [1376, 192],
        [448, 224],
        [800, 224],
        [1376, 224],
        [448, 256],
        [800, 256],
        [1376, 256],
        [448, 288],
        [800, 288],
        [1376, 288],
        [448, 320],
        [800, 320],
        [1376, 320],
        [448, 352],
        [800, 352],
        [1376, 352],
        [448, 384],
        [800, 384],
        [1376, 384],
        [448, 416],
        [800, 416],
        [544, 736],
        [1312, 736],
        [544, 768],
        [1312, 768],
        [544, 800],
        [1312, 800],
        [544, 832],
        [1312, 832],
        [544, 864],
        [1312, 864],
        [1312, 896],
        [1312, 928],
        [1312, 960],
        [1312, 992],
        [544, 1024],
        [1312, 1024],
        [544, 1056],
        [1312, 1056],
        [544, 1088],
        [1312, 1088],
      ],
    },
    {
      key: "wall_967631cdh32",
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: -30,
            w: 32,
            h: 62,
          },
        ],
      },
      cells: [[1376, 416]],
    },
    {
      key: "wall_91b7dd21h16",
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: -32,
            w: 32,
            h: 50,
          },
        ],
      },
      cells: [
        [1376, 512],
        [1312, 672],
        [544, 992],
      ],
    },
    {
      key: "wall_a1723b19h16",
      colliders: {
        default: [],
      },
      cells: [[1312, 544]],
    },
    {
      key: "wall_282a247dh32",
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: -30,
            w: 32,
            h: 62,
          },
        ],
      },
      cells: [[1312, 576]],
    },
    {
      key: "wall_b37c6bc5h32",
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: -30,
            w: 32,
            h: 30,
          },
        ],
      },
      cells: [
        [32, 704],
        [64, 704],
        [96, 704],
        [128, 704],
        [160, 704],
        [192, 704],
        [352, 704],
        [384, 704],
        [416, 704],
        [448, 704],
        [480, 704],
        [512, 704],
        [576, 704],
        [608, 704],
        [640, 704],
        [672, 704],
        [704, 704],
        [736, 704],
        [768, 704],
        [800, 704],
        [832, 704],
        [992, 704],
        [1024, 704],
        [1056, 704],
        [1088, 704],
        [1120, 704],
        [1152, 704],
        [1184, 704],
        [1216, 704],
        [1248, 704],
        [1280, 704],
      ],
    },
    {
      key: "wall_f010aad9h32",
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: -30,
            w: 32,
            h: 30,
          },
        ],
      },
      cells: [
        [224, 704],
        [864, 704],
      ],
    },
    {
      key: "wall_e635d125h32",
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: -30,
            w: 32,
            h: 30,
          },
        ],
      },
      cells: [
        [320, 704],
        [960, 704],
      ],
    },
    {
      key: "wall_86f96691h16",
      colliders: {
        default: [],
      },
      cells: [[544, 704]],
    },
    {
      key: "wall_5054ba3dh16",
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: 0,
            w: 32,
            h: 34,
          },
        ],
      },
      cells: [[1312, 704]],
    },
    {
      key: "wall_2df54e49h32",
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: -30,
            w: 32,
            h: 62,
          },
        ],
      },
      cells: [[544, 896]],
    },
    {
      key: "wall_77148a99h16",
      colliders: {
        default: [
          {
            type: "rect",
            x: 18,
            y: 20,
            w: 14,
            h: 12,
          },
        ],
      },
      cells: [[0, 1120]],
    },
    {
      key: "wall_e2476605h16",
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: 20,
            w: 32,
            h: 12,
          },
        ],
      },
      cells: [
        [32, 1120],
        [64, 1120],
        [96, 1120],
        [128, 1120],
        [160, 1120],
        [192, 1120],
        [224, 1120],
        [256, 1120],
        [288, 1120],
        [320, 1120],
        [352, 1120],
        [384, 1120],
        [416, 1120],
        [448, 1120],
        [480, 1120],
        [512, 1120],
        [544, 1120],
        [576, 1120],
        [608, 1120],
        [640, 1120],
        [672, 1120],
        [704, 1120],
        [736, 1120],
        [768, 1120],
        [800, 1120],
        [832, 1120],
        [864, 1120],
        [896, 1120],
        [928, 1120],
        [960, 1120],
        [992, 1120],
        [1024, 1120],
        [1056, 1120],
        [1088, 1120],
        [1120, 1120],
        [1152, 1120],
        [1184, 1120],
        [1216, 1120],
        [1248, 1120],
        [1280, 1120],
        [1312, 1120],
        [1344, 1120],
        [1376, 1120],
        [1408, 1120],
        [1440, 1120],
        [1472, 1120],
        [1504, 1120],
        [1536, 1120],
        [1568, 1120],
        [1600, 1120],
        [1632, 1120],
        [1664, 1120],
        [1696, 1120],
        [1728, 1120],
        [1760, 1120],
        [1792, 1120],
        [1824, 1120],
        [1856, 1120],
      ],
    },
    {
      key: "wall_c1bf7b19h16",
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: 20,
            w: 12,
            h: 12,
          },
        ],
      },
      cells: [[1888, 1120]],
    },
  ],
  items: [
    {
      key: "item_09",
      at: {
        x: 224,
        y: 128,
      },
      colliders: {
        default: [],
      },
      interact: [
        {
          type: "rect",
          x: -24,
          y: -36,
          w: 110,
          h: 96,
        },
      ],
      templateObjectKey: "meeting-a-whiteboard",
    },
    {
      key: "item_09",
      at: {
        x: 608,
        y: 128,
      },
      colliders: {
        default: [],
      },
      interact: [
        {
          type: "rect",
          x: -24,
          y: -36,
          w: 110,
          h: 96,
        },
      ],
      templateObjectKey: "meeting-b-whiteboard",
    },
    {
      key: "item_12",
      at: {
        x: 96,
        y: 160,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 14,
            y: 4,
            w: 64,
            h: 28,
          },
        ],
      },
      interact: [
        {
          type: "circle",
          x: 46,
          y: 24,
          r: 64,
        },
      ],
    },
    {
      key: "item_17",
      at: {
        x: 512,
        y: 192,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 2,
            y: 2,
            w: 24,
            h: 16,
          },
        ],
      },
      interact: [
        {
          type: "circle",
          x: 16,
          y: 22,
          r: 56,
        },
      ],
      templateObjectKey: "meeting-b-recorder",
    },
    {
      key: "item_21",
      at: {
        x: 1696,
        y: 192,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 2,
            y: 2,
            w: 28,
            h: 14,
          },
        ],
      },
      interact: [],
      elevation: 1,
    },
    {
      key: "item_32",
      at: {
        x: 128,
        y: 256,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 2,
            y: 4,
            w: 28,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_32",
      at: {
        x: 352,
        y: 256,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 2,
            y: 4,
            w: 28,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_32",
      at: {
        x: 544,
        y: 256,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 2,
            y: 4,
            w: 28,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_32",
      at: {
        x: 704,
        y: 256,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 2,
            y: 4,
            w: 28,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_32",
      at: {
        x: 128,
        y: 288,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 2,
            y: 4,
            w: 28,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_32",
      at: {
        x: 352,
        y: 288,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 2,
            y: 4,
            w: 28,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_32",
      at: {
        x: 544,
        y: 288,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 2,
            y: 4,
            w: 28,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_32",
      at: {
        x: 704,
        y: 288,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 2,
            y: 4,
            w: 28,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_40",
      at: {
        x: 1504,
        y: 288,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: 0,
            w: 32,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_40",
      at: {
        x: 1568,
        y: 288,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: 0,
            w: 32,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_40",
      at: {
        x: 1632,
        y: 288,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: 0,
            w: 32,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_40",
      at: {
        x: 1696,
        y: 288,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: 0,
            w: 32,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_40",
      at: {
        x: 1760,
        y: 288,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: 0,
            w: 32,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_32",
      at: {
        x: 160,
        y: 320,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 2,
            y: 4,
            w: 28,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_32",
      at: {
        x: 224,
        y: 320,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 2,
            y: 4,
            w: 28,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_32",
      at: {
        x: 256,
        y: 320,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 2,
            y: 4,
            w: 28,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_32",
      at: {
        x: 320,
        y: 320,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 2,
            y: 4,
            w: 28,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_32",
      at: {
        x: 608,
        y: 320,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 2,
            y: 4,
            w: 28,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_32",
      at: {
        x: 640,
        y: 320,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 2,
            y: 4,
            w: 28,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_40",
      at: {
        x: 1504,
        y: 352,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: 0,
            w: 32,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_40",
      at: {
        x: 1568,
        y: 352,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: 0,
            w: 32,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_40",
      at: {
        x: 1632,
        y: 352,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: 0,
            w: 32,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_40",
      at: {
        x: 1696,
        y: 352,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: 0,
            w: 32,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_40",
      at: {
        x: 1760,
        y: 352,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: 0,
            w: 32,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_43",
      at: {
        x: 1504,
        y: 480,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 26,
            y: 0,
            w: 44,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_43",
      at: {
        x: 1600,
        y: 480,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 26,
            y: 0,
            w: 44,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_43",
      at: {
        x: 1696,
        y: 480,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 26,
            y: 0,
            w: 44,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_47",
      at: {
        x: 416,
        y: 768,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 2,
            y: 2,
            w: 90,
            h: 24,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_49",
      at: {
        x: 768,
        y: 768,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 4,
            y: 20,
            w: 56,
            h: 24,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_52",
      at: {
        x: 1184,
        y: 768,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: 20,
            w: 64,
            h: 24,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_53",
      at: {
        x: 352,
        y: 768,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 6,
            y: 14,
            w: 20,
            h: 16,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_57",
      at: {
        x: 576,
        y: 832,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 4,
            y: 14,
            w: 24,
            h: 30,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_58",
      at: {
        x: 1280,
        y: 864,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 8,
            y: 4,
            w: 20,
            h: 56,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_59",
      at: {
        x: 96,
        y: 832,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: 2,
            w: 96,
            h: 32,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_60",
      at: {
        x: 192,
        y: 864,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 2,
            y: 16,
            w: 26,
            h: 16,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_61",
      at: {
        x: 640,
        y: 832,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 32,
            y: 28,
            w: 26,
            h: 24,
          },
          {
            type: "rect",
            x: 6,
            y: 28,
            w: 24,
            h: 12,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_62",
      at: {
        x: 768,
        y: 832,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 6,
            y: 28,
            w: 26,
            h: 24,
          },
          {
            type: "rect",
            x: 34,
            y: 28,
            w: 24,
            h: 12,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_63",
      at: {
        x: 1056,
        y: 832,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 4,
            y: 12,
            w: 56,
            h: 18,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_64",
      at: {
        x: 96,
        y: 896,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 26,
            y: 28,
            w: 42,
            h: 16,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_65",
      at: {
        x: 64,
        y: 864,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 4,
            y: 2,
            w: 24,
            h: 16,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_61",
      at: {
        x: 640,
        y: 896,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 32,
            y: 28,
            w: 26,
            h: 24,
          },
          {
            type: "rect",
            x: 6,
            y: 28,
            w: 24,
            h: 12,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_62",
      at: {
        x: 768,
        y: 896,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 6,
            y: 28,
            w: 26,
            h: 24,
          },
          {
            type: "rect",
            x: 34,
            y: 28,
            w: 24,
            h: 12,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_66",
      at: {
        x: 1184,
        y: 928,
      },
      colliders: {
        default: [
          {
            type: "poly",
            points: [
              [62, 16],
              [32, 16],
              [32, 28],
              [14, 28],
              [14, 40],
              [32, 40],
              [32, 58],
              [62, 58],
              [62, 58],
              [62, 58],
            ],
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_67",
      at: {
        x: 1280,
        y: 960,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 10,
            y: 4,
            w: 20,
            h: 44,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_72",
      at: {
        x: 1280,
        y: 1088,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 14,
            y: 4,
            w: 16,
            h: 46,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_75",
      at: {
        x: 1120,
        y: 66,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: 4,
            w: 64,
            h: 24,
          },
        ],
        open: [
          {
            type: "rect",
            x: 0,
            y: 4,
            w: 10,
            h: 24,
          },
          {
            type: "rect",
            x: 54,
            y: 4,
            w: 10,
            h: 24,
          },
        ],
      },
      interact: [
        {
          type: "circle",
          x: 32,
          y: 32,
          r: 80,
        },
      ],
      doorKey: "door:entrance",
    },
    {
      key: "item_76",
      at: {
        x: 192,
        y: 480,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: 6,
            w: 64,
            h: 24,
          },
        ],
        open: [
          {
            type: "rect",
            x: 0,
            y: 6,
            w: 2,
            h: 36,
          },
          {
            type: "rect",
            x: 62,
            y: 6,
            w: 2,
            h: 36,
          },
        ],
      },
      interact: [
        {
          type: "circle",
          x: 32,
          y: 30,
          r: 80,
        },
      ],
      doorKey: "door:meeting-a",
    },
    {
      key: "item_76",
      at: {
        x: 608,
        y: 480,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: 6,
            w: 64,
            h: 24,
          },
        ],
        open: [
          {
            type: "rect",
            x: 0,
            y: 6,
            w: 2,
            h: 36,
          },
          {
            type: "rect",
            x: 62,
            y: 6,
            w: 2,
            h: 36,
          },
        ],
      },
      interact: [
        {
          type: "circle",
          x: 32,
          y: 30,
          r: 80,
        },
      ],
      doorKey: "door:meeting-b",
    },
    {
      key: "item_77",
      at: {
        x: 1348,
        y: 480,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 40,
            y: -14,
            w: 6,
            h: 96,
          },
        ],
        open: [
          {
            type: "poly",
            points: [
              [46, 32],
              [28, 24],
              [28, 74],
              [46, 82],
            ],
          },
        ],
      },
      interact: [
        {
          type: "circle",
          x: 42,
          y: 32,
          r: 80,
        },
      ],
      doorKey: "door:event-hall",
    },
    {
      key: "item_76",
      at: {
        x: 256,
        y: 736,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: 6,
            w: 64,
            h: 24,
          },
        ],
        open: [
          {
            type: "rect",
            x: 0,
            y: 6,
            w: 2,
            h: 36,
          },
          {
            type: "rect",
            x: 62,
            y: 6,
            w: 2,
            h: 36,
          },
        ],
      },
      interact: [
        {
          type: "circle",
          x: 32,
          y: 30,
          r: 80,
        },
      ],
      doorKey: "door:pantry",
    },
    {
      key: "item_76",
      at: {
        x: 896,
        y: 736,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: 6,
            w: 64,
            h: 24,
          },
        ],
        open: [
          {
            type: "rect",
            x: 0,
            y: 6,
            w: 2,
            h: 36,
          },
          {
            type: "rect",
            x: 62,
            y: 6,
            w: 2,
            h: 36,
          },
        ],
      },
      interact: [
        {
          type: "circle",
          x: 32,
          y: 30,
          r: 80,
        },
      ],
      doorKey: "door:focus",
    },
    {
      key: "item_31",
      at: {
        x: 128,
        y: 320,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 26,
            y: 24,
            w: 204,
            h: 60,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_03",
      at: {
        x: 928,
        y: 128,
      },
      colliders: {
        default: [
          {
            type: "poly",
            points: [
              [0, 66],
              [26, 66],
              [28, 40],
              [132, 40],
              [132, 66],
              [160, 66],
              [160, 6],
              [0, 6],
            ],
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_04",
      at: {
        x: 544,
        y: 320,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 26,
            y: 24,
            w: 140,
            h: 60,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_10",
      at: {
        x: 1056,
        y: 768,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: 16,
            w: 94,
            h: 24,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_78",
      at: {
        x: 1152,
        y: 1088,
      },
      colliders: {
        default: [
          {
            type: "poly",
            points: [
              [36, 26],
              [36, 36],
              [2, 36],
              [2, 54],
              [20, 62],
              [76, 62],
              [94, 54],
              [94, 36],
              [60, 36],
              [60, 26],
            ],
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_79",
      at: {
        x: 32,
        y: 768,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: 16,
            w: 32,
            h: 24,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_33",
      at: {
        x: 160,
        y: 1088,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 14,
            y: 32,
            w: 66,
            h: 72,
          },
        ],
      },
      interact: [
        {
          type: "rect",
          x: 14,
          y: 104,
          w: 66,
          h: 32,
        },
        {
          type: "rect",
          x: 14,
          y: 0,
          w: 66,
          h: 32,
        },
      ],
      trigger: "press",
      tableTennisKey: "pantry-table-tennis",
    },
    {
      key: "item_40",
      at: {
        x: 1504,
        y: 416,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: 0,
            w: 32,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_40",
      at: {
        x: 1568,
        y: 416,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: 0,
            w: 32,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_40",
      at: {
        x: 1632,
        y: 416,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: 0,
            w: 32,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_40",
      at: {
        x: 1696,
        y: 416,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: 0,
            w: 32,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "item_40",
      at: {
        x: 1760,
        y: 416,
      },
      colliders: {
        default: [
          {
            type: "rect",
            x: 0,
            y: 0,
            w: 32,
            h: 20,
          },
        ],
      },
      interact: [],
    },
    {
      key: "radio",
      at: {
        x: 128,
        y: 854,
      },
      colliders: {
        default: [],
      },
      interact: [
        {
          type: "circle",
          x: 16,
          y: 8,
          r: 64,
        },
      ],
      templateObjectKey: "pantry-radio",
    },
  ],
  builtinItems: [
    {
      templateObjectKey: "lobby-cabinet",
      itemKey: "cabinet",
      tx: 30,
      ty: 1,
      dir: "down",
      zoneKey: null,
    },
    {
      templateObjectKey: "lobby-calendar",
      itemKey: "calendar",
      tx: 36,
      ty: 1,
      dir: "down",
      zoneKey: null,
    },
    {
      templateObjectKey: "meeting-a-whiteboard",
      itemKey: "whiteboard",
      tx: 7,
      ty: 3,
      dir: "down",
      zoneKey: "meeting-a",
    },
    {
      templateObjectKey: "meeting-b-whiteboard",
      itemKey: "whiteboard",
      tx: 19,
      ty: 3,
      dir: "down",
      zoneKey: "meeting-b",
    },
    {
      templateObjectKey: "pantry-radio",
      itemKey: "radio",
      tx: 4,
      ty: 26,
      dir: "down",
      zoneKey: "pantry",
    },
    {
      templateObjectKey: "meeting-b-recorder",
      itemKey: "recorder",
      tx: 16,
      ty: 5,
      dir: "down",
      zoneKey: "meeting-b",
    },
  ],
  doors: [
    {
      doorKey: "door:entrance",
      areaKey: null,
      zoneKey: null,
    },
    {
      doorKey: "door:meeting-a",
      areaKey: null,
      zoneKey: "meeting-a",
    },
    {
      doorKey: "door:meeting-b",
      areaKey: null,
      zoneKey: "meeting-b",
    },
    {
      doorKey: "door:event-hall",
      areaKey: "event-hall",
      zoneKey: "event-hall",
    },
    {
      doorKey: "door:pantry",
      areaKey: null,
      zoneKey: "pantry",
    },
    {
      doorKey: "door:focus",
      areaKey: null,
      zoneKey: "focus",
    },
  ],
  surfaces: [
    {
      elevation: 1,
      shape: {
        type: "poly",
        points: [
          [1536, 120],
          [1528, 128],
          [1528, 194],
          [1536, 202],
          [1760, 202],
          [1768, 194],
          [1768, 128],
          [1760, 120],
        ],
      },
      solid: true,
    },
  ],
  stairs: [
    {
      stairsKey: "stairs_01",
      rect: {
        x: 1508,
        y: 128,
        w: 22,
        h: 40,
      },
      lower: 0,
      upper: 1,
      upperEnd: "right",
    },
    {
      stairsKey: "stairs_02",
      rect: {
        x: 1766,
        y: 128,
        w: 22,
        h: 40,
      },
      lower: 0,
      upper: 1,
      upperEnd: "left",
    },
  ],
} as TeamOfficeData;
