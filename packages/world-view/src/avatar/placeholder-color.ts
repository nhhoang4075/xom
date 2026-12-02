/** Placeholder avatar colour until layered avatars exist (spec/13). Pure: no Phaser import. */

/** Stable hue (0-359) computed from the user id, so each person keeps one colour. */
export function hueOf(userId: string): number {
  let h = 0;
  for (let i = 0; i < userId.length; i++) h = (h * 31 + userId.charCodeAt(i)) % 360;
  return h;
}

/** Placeholder body colour (0xRRGGBB) for a user: HSL with hue from {@link hueOf}, saturation 65%, lightness 50%. */
export function placeholderColor(userId: string): number {
  const h = hueOf(userId) / 360;
  const s = 0.65;
  const l = 0.5;
  const a = s * Math.min(l, 1 - l);
  const channel = (n: number) => {
    const k = (n + h * 12) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  const byte = (v: number) => Math.round(v * 255);
  return (byte(channel(0)) << 16) | (byte(channel(8)) << 8) | byte(channel(4));
}
