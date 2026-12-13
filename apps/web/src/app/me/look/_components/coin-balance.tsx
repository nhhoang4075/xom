"use client";

import { useMyCoins } from "#src/hooks/use-wearable-shop.ts";
import { formatCoins } from "#src/lib/look/coins.ts";
import styles from "./coin-balance.module.css";

export function CoinBalance() {
  const coins = useMyCoins();
  if (coins === null) return null;
  return (
    <span className={styles.chip}>
      <span className={styles.coin} aria-hidden="true" />
      <span className={styles.amount}>{formatCoins(coins)} Xu</span>
    </span>
  );
}
