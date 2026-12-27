import { worldAssetUrl } from "@xom/world-view/assets";
import { spaceItemArtOf, spaceItemFrame, spaceItemSheetPath } from "@xom/world-view/space-items";
import { ASSETS_URL } from "#src/lib/world/assets-url.ts";
import styles from "./space-item-shop.module.css";

type Dir = "down" | "left" | "right" | "up";

export function SpaceItemPicture({
  itemKey,
  dir = "down",
  pixel,
}: {
  itemKey: string;
  dir?: Dir;
  pixel: number;
}) {
  const art = spaceItemArtOf(itemKey);
  if (!art) return null;
  const { w, h } = art.frame;
  const frame = spaceItemFrame(art, false, 0, dir);
  const column = frame % art.columns;
  const row = Math.floor(frame / art.columns);
  return (
    <span
      className={styles.picture}
      aria-hidden="true"
      style={{
        width: w * pixel,
        height: h * pixel,
        backgroundImage: `url("${worldAssetUrl(spaceItemSheetPath(itemKey), ASSETS_URL)}")`,
        backgroundSize: `${art.columns * w * pixel}px ${art.dirs.length * h * pixel}px`,
        backgroundPosition: `${-column * w * pixel}px ${-row * h * pixel}px`,
      }}
    />
  );
}
