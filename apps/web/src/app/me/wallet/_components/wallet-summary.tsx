"use client";

import { useQuery } from "@tanstack/react-query";
import { Button, Card, Skeleton } from "@xom/ui";
import { FormError } from "#src/components/form-message.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import styles from "./wallet-summary.module.css";

const number = new Intl.NumberFormat("vi-VN");

export function WalletSummary({ userId }: { userId: string }) {
  const wallets = useQuery({
    queryKey: ["me", "wallets", userId],
    queryFn: () => api.myWallets(),
    staleTime: 0,
    retry: 1,
  });

  if (wallets.isPending) return <Skeleton />;
  if (wallets.isError)
    return (
      <div className={styles.error}>
        <FormError>Không tải được số dư</FormError>
        <Button loading={wallets.isFetching} onClick={() => void wallets.refetch()}>
          Thử lại
        </Button>
      </div>
    );

  const w = wallets.data;
  return (
    <section className={styles.grid} aria-label="Số dư">
      <Card>
        <div className={styles.card}>
          <span className={styles.label}>Xu</span>
          <strong className={styles.value}>{number.format(w.coins)}</strong>
          <span className={styles.hint}>Hôm nay kiếm được {number.format(w.todayEarnedCoins)} Xu</span>
        </div>
      </Card>
      <Card>
        <div className={styles.card}>
          <span className={styles.label}>XP · cấp {w.userLevel}</span>
          <strong className={styles.value}>{number.format(w.xp)}</strong>
          <span className={styles.hint}>Cấp kế tiếp ở {number.format(w.nextLevelXp)} XP</span>
        </div>
      </Card>
    </section>
  );
}
