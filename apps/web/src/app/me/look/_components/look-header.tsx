import page from "#src/components/page.module.css";
import { CoinBalance } from "./coin-balance.tsx";
import styles from "./look-header.module.css";

export function LookHeader() {
  return (
    <div className={styles.header}>
      <h1 className={page.title3xl}>Diện mạo</h1>
      <CoinBalance />
    </div>
  );
}
