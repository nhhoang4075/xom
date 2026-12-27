import { Icon } from "@xom/ui";
import { Check } from "lucide-react";
import styles from "./step-list.module.css";

const STEPS = ["Mẫu xóm", "Thông tin", "Mời bạn"];

export function StepList({ current }: { current: number }) {
  return (
    <ol className={styles.steps}>
      {STEPS.map((label, index) => (
        <li
          key={label}
          data-done={current > index + 1}
          className={styles.step}
          aria-current={current === index + 1 ? "step" : undefined}
        >
          <span className={styles.number}>
            {current > index + 1 ? <Icon icon={Check} size={16} /> : index + 1}
          </span>
          {label}
        </li>
      ))}
    </ol>
  );
}
