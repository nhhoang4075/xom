export interface SpaceItemPiece {
  file: string;
  sx: number;
  sy: number;
  w: number;
  h: number;
  dx: number;
  dy: number;
}

const SINGLES = "1_Interiors/16x16/Theme_Sorter_Singles";
const SHEETS = "1_Interiors/16x16/Theme_Sorter";
const ANIMATED = "3_Animated_objects/16x16/spritesheets";

const whole = (file: string, w: number, h: number, dx = 0): SpaceItemPiece => ({
  file,
  sx: 0,
  sy: 0,
  w,
  h,
  dx,
  dy: 0,
});

const cut = (file: string, sx: number, sy: number, w: number, h: number, dx = 0): SpaceItemPiece => ({
  file,
  sx,
  sy,
  w,
  h,
  dx,
  dy: 0,
});

const classroom = (n: number) =>
  `${SINGLES}/5_Classroom_and_Library_Singles/Classroom_and_Library_Singles_${n}.png`;
const conference = (n: number) => `${SINGLES}/13_Conference_Hall_Singles/Conference_Hall_Singles_${n}.png`;
const living = (n: number) => `${SINGLES}/2_Living_Room_Singles/Living_Room_Singles_${n}.png`;
const grocery = (n: number) => `${SINGLES}/16_Grocery_Store_Singles/Grocery_Store_Singles_${n}.png`;
const single = (folder: string, name: string, w: number, h: number) =>
  whole(`${SINGLES}/${folder}/${name}.png`, w, h);
const balloon = (n: number) => single("10_Birthday_Party_Singles", `Birthday_Party_Singles_${n}`, 16, 32);
const sofaSheet = `${SHEETS}/2_LivingRoom_16x16.png`;
const genericSheet = `${SHEETS}/1_Generic_16x16.png`;
const interiorsSheet = "1_Interiors/16x16/Interiors_16x16.png";
const grocery72 = whole(grocery(72), 32, 48);

export const SPACE_ITEM_SOURCES: Readonly<Record<string, readonly SpaceItemPiece[]>> = {
  whiteboard: [whole(classroom(39), 32, 32)],
  note_board: [whole(classroom(33), 32, 16)],
  fame_board: [whole(classroom(32), 32, 32)],
  projector: [
    whole(conference(50), 16, 48),
    whole(conference(51), 16, 48, 16),
    whole(conference(52), 16, 48, 32),
  ],
  painting: [whole(`${SINGLES}/7_Art_Singles/Art_Singles_46.png`, 16, 32)],
  wall_clock: [whole(`${ANIMATED}/animated_cuckoo_clock.png`, 160, 32)],
  mascot_cat: [whole(`${ANIMATED}/animated_cat.png`, 576, 16)],
  potted_plant: [whole(living(16), 16, 32)],
  big_plant: [whole(living(18), 32, 48)],
  floor_lamp: [whole(living(87), 16, 48)],
  sofa: [cut(sofaSheet, 16, 453, 16, 27), cut(sofaSheet, 48, 453, 16, 27, 16)],
  bench: [cut(genericSheet, 33, 254, 31, 18)],
  rug: [cut(genericSheet, 48, 355, 32, 27)],
  balloon_yellow: [balloon(33)],
  balloon_blue: [balloon(34)],
  balloon_red: [balloon(35)],
  balloon_green: [balloon(36)],
  easel: [single("7_Art_Singles", "Art_Singles_38", 16, 32)],
  christmas_tree: [single("15_Christmas_Singles", "Christmas_SIngles_5", 32, 48)],
  snack_fridge: [grocery72],
  piano: [single("6_Music_and_Sport", "Music_and_Sport_Singles_31", 32, 48)],
  gold_statue: [single("21_Clothing_Store_Singles", "Clothing_Store_Singles_6", 16, 48)],
  recorder: [cut(interiorsSheet, 32, 16192, 16, 32)],
};

export const UNTRIMMED_SPACE_ITEMS: ReadonlySet<string> = new Set([
  "potted_plant",
  "big_plant",
  "floor_lamp",
  "balloon_yellow",
  "balloon_blue",
  "balloon_red",
  "balloon_green",
  "easel",
  "christmas_tree",
  "snack_fridge",
  "piano",
  "gold_statue",
  "recorder",
]);

export interface SpaceItemLoop {
  frameW: number;
  frameH: number;
  frames: number;
  frameMs: number;
}

export const SPACE_ITEM_LOOPS: Readonly<Record<string, SpaceItemLoop>> = {
  wall_clock: { frameW: 16, frameH: 32, frames: 10, frameMs: 150 },
  mascot_cat: { frameW: 48, frameH: 16, frames: 12, frameMs: 180 },
};

export const LOCK_SIGN_SOURCES: Readonly<Record<"lock_sign_open" | "lock_sign_closed", SpaceItemPiece>> = {
  lock_sign_closed: whole(grocery(1), 16, 32),
  lock_sign_open: whole(grocery(2), 16, 32),
};
