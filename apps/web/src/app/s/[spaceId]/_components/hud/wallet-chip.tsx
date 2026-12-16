"use client";

import { XuCoin } from "#src/components/xu-coin.tsx";
import { useMyCoins } from "#src/hooks/use-wearable-shop.ts";
import { formatCoins } from "#src/lib/look/coins.ts";
import styles from "./wallet-chip.module.css";

export function WalletChip({
  pressed = false,
  onOpen,
}: {
  pressed?: boolean;
  onOpen?: (button: HTMLElement) => void;
}) {
  const coins = useMyCoins();
  const amount = coins === null ? "—" : formatCoins(coins);
  return (
    <button
      type="button"
      className={styles.wallet}
      aria-pressed={pressed}
      disabled={!onOpen}
      aria-label={coins === null ? "Ví Xu" : `Ví Xu: ${amount} Xu`}
      onClick={(event) => onOpen?.(event.currentTarget)}
    >
      <XuCoin size={24} />
      <span className={styles.amount}>{amount}</span>
    </button>
  );
}
