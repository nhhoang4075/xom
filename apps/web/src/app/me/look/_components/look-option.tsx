import type { Look } from "@xom/protocol";
import { type FrameCrop, LookFigure } from "#src/components/look-figure.tsx";
import { formatCoins } from "#src/lib/look/coins.ts";
import styles from "./look-option.module.css";

export function LookOption({
  label,
  look,
  crop,
  selected,
  onSelect,
  price,
}: {
  label: string;
  look: Look;
  crop: FrameCrop;
  selected: boolean;
  onSelect: (look: Look) => void;
  price?: number;
}) {
  return (
    <button
      type="button"
      className={styles.option}
      aria-label={price === undefined ? label : `${label}, ${formatCoins(price)} Xu`}
      aria-pressed={selected}
      onClick={() => onSelect(look)}
    >
      <LookFigure look={look} crop={crop} className={styles.figure} />
      {price === undefined ? null : (
        <span className={styles.price} aria-hidden="true">
          <span className={styles.coin} />
          {formatCoins(price)}
        </span>
      )}
    </button>
  );
}
