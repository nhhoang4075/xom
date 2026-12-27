import styles from "./step-progress.module.css";

const STEPS = ["Tên", "Nhân vật", "Ảnh đại diện"] as const;

export function StepProgress({ current }: { current: 1 | 2 | 3 }) {
  return (
    <div
      className={styles.progress}
      role="progressbar"
      aria-label="Bắt đầu"
      aria-valuemin={1}
      aria-valuemax={STEPS.length}
      aria-valuenow={current}
      aria-valuetext={`Bước ${current}/${STEPS.length}: ${STEPS[current - 1]}`}
    >
      {STEPS.map((label, index) => (
        <span key={label} className={styles.step} data-reached={index < current || undefined}>
          {label}
        </span>
      ))}
    </div>
  );
}
