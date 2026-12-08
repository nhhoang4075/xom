import type { Look } from "@xom/protocol";
import { type FrameCrop, LookFigure } from "#src/components/look-figure.tsx";
import styles from "./look-option.module.css";

export function LookOption({
  label,
  look,
  crop,
  selected,
  onSelect,
}: {
  label: string;
  look: Look;
  crop: FrameCrop;
  selected: boolean;
  onSelect: (look: Look) => void;
}) {
  return (
    <button
      type="button"
      className={styles.option}
      aria-label={label}
      aria-pressed={selected}
      onClick={() => onSelect(look)}
    >
      <LookFigure look={look} crop={crop} className={styles.figure} />
    </button>
  );
}
