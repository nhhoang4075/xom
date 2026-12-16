"use client";

import { XuCoin } from "#src/components/xu-coin.tsx";
import { useFundBalance } from "#src/hooks/use-fund.ts";
import { formatCoins } from "#src/lib/look/coins.ts";
import styles from "./fund-chip.module.css";

export function FundChip({
  spaceId,
  pressed = false,
  onOpen,
}: {
  spaceId: string;
  pressed?: boolean;
  onOpen?: (button: HTMLElement) => void;
}) {
  const balance = useFundBalance(spaceId);
  const amount = balance === null ? "—" : formatCoins(balance);
  return (
    <button
      type="button"
      className={styles.fund}
      aria-label={balance === null ? "Quỹ xóm" : `Quỹ xóm: ${amount} Xu`}
      aria-pressed={pressed}
      disabled={!onOpen}
      onClick={(event) => onOpen?.(event.currentTarget)}
    >
      <XuCoin size={16} />
      <span className={styles.amount}>{amount}</span>
    </button>
  );
}
