import type { Look } from "@xom/protocol";
import { LookFigure } from "./look-figure.tsx";
import styles from "./look-option.module.css";

export function LookOption({
  label,
  look,
  selected,
  onSelect,
}: {
  label: string;
  look: Look;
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
      <LookFigure look={look} className={styles.figure} />
    </button>
  );
}
