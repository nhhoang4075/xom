"use client";

import { Soon } from "#src/components/soon.tsx";
import { XuCoin } from "#src/components/xu-coin.tsx";
import { useFundBalance } from "#src/hooks/use-fund.ts";
import { formatCoins } from "#src/lib/look/coins.ts";
import styles from "./fund-chip.module.css";

export function FundChip({ spaceId }: { spaceId: string }) {
  const balance = useFundBalance(spaceId);
  return (
    <Soon>
      <button type="button" className={styles.fund} disabled>
        <XuCoin size={12} />
        Quỹ xóm <span className={styles.amount}>{balance === null ? "—" : `${formatCoins(balance)} Xu`}</span>
      </button>
    </Soon>
  );
}
