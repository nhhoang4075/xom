import type { Look } from "@xom/protocol";
import { Icon } from "@xom/ui";
import { Check } from "lucide-react";
import { type FrameCrop, LookFigure } from "#src/components/look-figure.tsx";
import { XuCoin } from "#src/components/xu-coin.tsx";
import { formatCoins } from "#src/lib/look/coins.ts";
import styles from "./look-option.module.css";

export function LookOption({
  label,
  look,
  crop,
  selected,
  onSelect,
  price,
  bought = false,
}: {
  label: string;
  look: Look;
  crop: FrameCrop;
  selected: boolean;
  onSelect: (look: Look) => void;
  price?: number;
  bought?: boolean;
}) {
  return (
    <button
      type="button"
      className={styles.option}
      aria-label={price === undefined ? label : `${label}, ${bought ? "đã mua" : `${formatCoins(price)} Xu`}`}
      aria-pressed={selected}
      onClick={() => onSelect(look)}
    >
      <LookFigure look={look} crop={crop} className={styles.figure} />
      {price === undefined ? null : bought ? (
        <span className={styles.bought} aria-hidden="true">
          <Icon icon={Check} size={16} />
          Đã mua
        </span>
      ) : (
        <span className={styles.price} aria-hidden="true">
          <XuCoin size={12} />
          {formatCoins(price)}
        </span>
      )}
    </button>
  );
}
