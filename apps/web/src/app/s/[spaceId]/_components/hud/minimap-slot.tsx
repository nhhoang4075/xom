import { Icon } from "@xom/ui";
import { Map as MapIcon } from "lucide-react";
import { Soon } from "#src/components/soon.tsx";
import surface from "./hud-surface.module.css";
import styles from "./minimap-slot.module.css";

export function MinimapSlot() {
  return (
    <Soon className={styles.slot}>
      <section
        className={`${surface.surface} ${styles.minimap}`}
        aria-label="Bản đồ nhỏ"
        aria-disabled="true"
      >
        <Icon icon={MapIcon} size={24} />
        <span>Bản đồ nhỏ</span>
      </section>
    </Soon>
  );
}
