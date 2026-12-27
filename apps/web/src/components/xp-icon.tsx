import { PixelSprite } from "./pixel-sprite.tsx";

const SPRITE = [
  ".....oo.....",
  "....ohho....",
  "....ohlo....",
  "...ohllgo...",
  ".oohhllggoo.",
  "ohhhllllgggo",
  "olllggggssso",
  ".ooggggssoo.",
  "...ogggso...",
  "....ogso....",
  "....osso....",
  ".....oo.....",
];

const COLORS = { o: "#1d2470", h: "#dbe3ff", l: "#93a6ff", g: "#4f66e8", s: "#3142b0" };

export function XpIcon({ size = 16, className }: { size?: number; className?: string }) {
  return <PixelSprite rows={SPRITE} colors={COLORS} size={size} className={className} />;
}
