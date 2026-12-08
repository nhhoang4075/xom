const OUTLINES: ReadonlySet<string> = new Set(["#3a3a50", "#464660"]);
const DISTINCT_DISTANCE = 48;

const hex = (r: number, g: number, b: number) =>
  `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;

const channels = (colour: string) => [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16));

function distance(a: string, b: string): number {
  const other = channels(b);
  return Math.hypot(...channels(a).map((value, i) => value - (other[i] as number)));
}

export function swatchColours(pixels: Uint8ClampedArray, count: number): string[] {
  const seen = new Map<string, number>();
  for (let i = 0; i < pixels.length; i += 4) {
    if ((pixels[i + 3] as number) < 200) continue;
    const colour = hex(pixels[i] as number, pixels[i + 1] as number, pixels[i + 2] as number);
    if (!OUTLINES.has(colour)) seen.set(colour, (seen.get(colour) ?? 0) + 1);
  }
  const picked: string[] = [];
  for (const [colour] of [...seen].sort((a, b) => b[1] - a[1])) {
    if (picked.length === count) break;
    if (picked.every((other) => distance(colour, other) > DISTINCT_DISTANCE)) picked.push(colour);
  }
  return picked;
}
