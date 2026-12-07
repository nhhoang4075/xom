import styles from "./step-list.module.css";

const STEPS = ["Chọn mẫu xóm", "Thông tin", "Lời mời"];

export function StepList({ current }: { current: number }) {
  return (
    <ol className={styles.steps}>
      {STEPS.map((label, index) => (
        <li key={label} className={styles.step} aria-current={current === index + 1 ? "step" : undefined}>
          <span className={styles.number}>{index + 1}</span>
          {label}
        </li>
      ))}
    </ol>
  );
}
