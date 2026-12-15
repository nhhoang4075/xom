"use client";

import { Soon } from "#src/components/soon.tsx";
import { XuCoin } from "#src/components/xu-coin.tsx";
import { useMyCoins } from "#src/hooks/use-wearable-shop.ts";
import { formatCoins } from "#src/lib/look/coins.ts";
import styles from "./wallet-chip.module.css";

export function WalletChip() {
  const coins = useMyCoins();
  const amount = coins === null ? "—" : formatCoins(coins);
  return (
    <Soon>
      <button
        type="button"
        className={styles.wallet}
        disabled
        aria-label={coins === null ? "Ví Xu" : `Ví Xu: ${amount} Xu`}
      >
        <XuCoin size={24} />
        <span className={styles.amount}>{amount}</span>
      </button>
    </Soon>
  );
}
