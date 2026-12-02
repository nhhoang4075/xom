import { KEY_RAMPS, PALETTES, type PaletteChannel } from "@xom/core/catalog/wearables";

export type Rgb = readonly [number, number, number];

export interface ColourMapping {
  from: Rgb;
  to: Rgb;
}

export interface ChannelChoice {
  channel: PaletteChannel;
  variant: string;
}

export function parseHex(hex: string): Rgb {
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}

const pack = (r: number, g: number, b: number) => (r << 16) | (g << 8) | b;

export function channelMapping(choice: ChannelChoice): ColourMapping[] {
  const target = PALETTES[choice.channel][choice.variant]?.ramp;
  if (!target) return [];
  const mappings: ColourMapping[] = [];
  KEY_RAMPS[choice.channel].forEach((key, index) => {
    mappings.push({ from: parseHex(key), to: parseHex(target[index] as string) });
  });
  return mappings;
}

export function recolourMapping(choices: readonly ChannelChoice[]): ColourMapping[] {
  const claimed = new Set<number>();
  const merged: ColourMapping[] = [];
  for (const choice of choices)
    for (const mapping of channelMapping(choice)) {
      const key = pack(...mapping.from);
      if (claimed.has(key)) continue;
      claimed.add(key);
      merged.push(mapping);
    }
  return merged;
}

export function changesColours(mappings: readonly ColourMapping[]): boolean {
  return mappings.some((m) => pack(...m.from) !== pack(...m.to));
}

export function recolourKey(choices: readonly ChannelChoice[]): string {
  return choices.map((c) => `${c.channel}:${c.variant}`).join("+");
}

export function swapPalette(data: Uint8ClampedArray, mappings: readonly ColourMapping[]): void {
  if (!changesColours(mappings)) return;
  const table = new Map<number, Rgb>();
  for (const m of mappings) {
    const key = pack(...m.from);
    if (!table.has(key)) table.set(key, m.to);
  }
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const to = table.get(pack(data[i] as number, data[i + 1] as number, data[i + 2] as number));
    if (!to) continue;
    data[i] = to[0];
    data[i + 1] = to[1];
    data[i + 2] = to[2];
  }
}
