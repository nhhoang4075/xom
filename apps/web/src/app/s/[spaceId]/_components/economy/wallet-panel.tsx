"use client";

import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "@xom/ui";
import { XpIcon } from "#src/components/xp-icon.tsx";
import { XuCoin } from "#src/components/xu-coin.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { userLevelProgress, WALLET_LEDGER_LINES, xpByLedgerLine } from "#src/lib/economy/fund-display.ts";
import { walletQueryKeys } from "#src/lib/economy/wallet-cache.ts";
import { formatCoins } from "#src/lib/look/coins.ts";
import styles from "./economy-panel.module.css";
import { LedgerList } from "./ledger-list.tsx";
import { LevelMeter } from "./level-meter.tsx";

export function WalletPanel({ visible }: { visible: boolean }) {
  const wallets = useQuery({ queryKey: walletQueryKeys.mine, queryFn: api.myWallets, enabled: visible });
  const ledger = useQuery({
    queryKey: walletQueryKeys.myLedger,
    queryFn: () => api.myLedger(WALLET_LEDGER_LINES),
    enabled: visible,
  });
  const xpLedger = useQuery({
    queryKey: walletQueryKeys.myXpLedger,
    queryFn: () => api.myLedger(WALLET_LEDGER_LINES, "xp"),
    enabled: visible,
  });
  const progress = wallets.data ? userLevelProgress(wallets.data) : null;
  const nextLevelText =
    wallets.data && progress
      ? progress.remaining === null
        ? "Đã đạt cấp cao nhất"
        : `Còn ${formatCoins(progress.remaining)} điểm kinh nghiệm để lên cấp ${wallets.data.userLevel + 1}`
      : "";

  return (
    <div className={styles.panel}>
      {wallets.data && progress ? (
        <section className={styles.summary} aria-label="Ví">
          <span className={styles.caption}>Số dư ví</span>
          <span className={styles.balance}>
            <XuCoin size={24} />
            {formatCoins(wallets.data.coins)} Xu
          </span>
          <div className={styles.level}>
            <span className={styles.levelHead}>
              Cấp {wallets.data.userLevel}
              <span
                className={styles.xp}
                role="img"
                aria-label={`${formatCoins(wallets.data.xp)} điểm kinh nghiệm`}
                title="Điểm kinh nghiệm"
              >
                {formatCoins(wallets.data.xp)}
                <XpIcon size={16} />
              </span>
            </span>
            <LevelMeter label="Tiến độ lên cấp" fill={progress.fill} valueText={nextLevelText} />
            <span className={styles.levelNote}>{nextLevelText}</span>
          </div>
        </section>
      ) : wallets.isError ? (
        <p className={styles.error} role="alert">
          Không tải được ví
        </p>
      ) : (
        <Skeleton variant="card" />
      )}
      <section className={styles.section} aria-label="Dòng sổ gần đây">
        <h3 className={styles.heading}>Gần đây</h3>
        <div className={styles.scroll}>
          {ledger.isError ? (
            <p className={styles.error} role="alert">
              Không tải được lịch sử Xu
            </p>
          ) : ledger.isPending ? (
            <Skeleton variant="card" />
          ) : (
            <LedgerList
              entries={ledger.data.items}
              showActor={false}
              emptyMessage="Ví chưa có dòng sổ nào"
              xp={xpByLedgerLine(ledger.data.items, xpLedger.data?.items ?? [])}
            />
          )}
        </div>
      </section>
    </div>
  );
}
