import { PixelSprite } from "./pixel-sprite.tsx";

export const XU_COIN_SPRITE = [
  "...oooooo...",
  "..ohhgggso..",
  ".ohhgggggso.",
  "ohgmggggmgso",
  "ohggmggmggso",
  "ohgggmmgggso",
  "ohgggmmgggso",
  "ohggmggmggso",
  "ohgmggggmgso",
  ".ohgggggsso.",
  "..osssssso..",
  "...oooooo...",
] as const;

const COLORS: Record<string, string> = {
  o: "#6b4210",
  h: "#ffe58a",
  g: "#f5b82e",
  s: "#c98a14",
  m: "#8a5a0b",
};

export function XuCoin({ size = 24, className }: { size?: number; className?: string }) {
  return <PixelSprite rows={XU_COIN_SPRITE} colors={COLORS} size={size} className={className} />;
}
