import styles from "./economy-panel.module.css";

export function LevelMeter({ label, fill, valueText }: { label: string; fill: number; valueText: string }) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: the native meter draws its fill offset from the track in WebKit
    <div
      className={styles.meter}
      role="meter"
      aria-label={label}
      aria-valuetext={valueText}
      aria-valuemin={0}
      aria-valuemax={1}
      aria-valuenow={fill}
    >
      <i className={styles.fill} style={{ width: `${Math.round(fill * 100)}%` }} />
    </div>
  );
}
