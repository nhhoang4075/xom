import { worldAssetUrl } from "@xom/world-view/assets";
import { SPACE_ITEM_LOOPS } from "@xom/world-view/space-items";
import { ASSETS_URL } from "#src/lib/world/assets-url.ts";
import styles from "./item-card.module.css";

export function ItemPicture({ itemKey }: { itemKey: string }) {
  const loop = SPACE_ITEM_LOOPS[itemKey];
  return (
    <span className={styles.picture} aria-hidden="true">
      <span
        className={loop ? styles.firstFrame : styles.whole}
        style={{
          backgroundImage: `url("${worldAssetUrl(`art/${itemKey}.png`, ASSETS_URL)}")`,
          ...(loop && {
            aspectRatio: `${loop.frameW} / ${loop.frameH}`,
            backgroundSize: `${loop.frames * 100}% 100%`,
            width: loop.frameW > loop.frameH ? "100%" : "auto",
            height: loop.frameW > loop.frameH ? "auto" : "100%",
          }),
        }}
      />
    </span>
  );
}
