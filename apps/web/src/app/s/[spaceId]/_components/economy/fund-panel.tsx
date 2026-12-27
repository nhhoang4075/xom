"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import type { Space } from "@xom/protocol";
import { Button, EmptyState, Icon, Skeleton } from "@xom/ui";
import { Lock } from "lucide-react";
import { useState } from "react";
import { XuCoin } from "#src/components/xu-coin.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { fundLevelProgress } from "#src/lib/economy/fund-display.ts";
import { walletQueryKeys } from "#src/lib/economy/wallet-cache.ts";
import { formatCoins } from "#src/lib/look/coins.ts";
import { ContributeDialog } from "./contribute-dialog.tsx";
import styles from "./economy-panel.module.css";
import { LedgerList } from "./ledger-list.tsx";
import { LevelMeter } from "./level-meter.tsx";

function isMember(role: Space["myRole"]): boolean {
  return role === "owner" || role === "admin" || role === "member";
}

export function FundPanel({
  spaceId,
  myRole,
  visible,
}: {
  spaceId: string;
  myRole: Space["myRole"];
  visible: boolean;
}) {
  const member = isMember(myRole);
  const [contributing, setContributing] = useState(false);
  const wallets = useQuery({
    queryKey: walletQueryKeys.mine,
    queryFn: api.myWallets,
    enabled: visible && member,
  });
  const fund = useQuery({
    queryKey: walletQueryKeys.fund(spaceId),
    queryFn: () => api.fund(spaceId),
    enabled: visible,
  });
  const ledger = useInfiniteQuery({
    queryKey: walletQueryKeys.fundLedger(spaceId),
    queryFn: ({ pageParam }) => api.fundLedger(spaceId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: visible && member,
  });
  const entries = ledger.data?.pages.flatMap((page) => page.items) ?? [];
  const progress = fund.data ? fundLevelProgress(fund.data) : null;

  return (
    <div className={styles.panel}>
      {fund.data && progress ? (
        <section className={styles.summary} aria-label="Quỹ xóm">
          <span className={styles.caption}>Số dư quỹ xóm</span>
          <span className={styles.balance}>
            <XuCoin size={24} />
            {formatCoins(fund.data.balance)} Xu
          </span>
          <div className={styles.level}>
            <span className={styles.levelHead}>Cấp xóm {fund.data.spaceLevel}</span>
            <LevelMeter
              label="Tiến độ lên cấp xóm"
              fill={progress.fill}
              valueText={
                progress.remaining === null
                  ? "Đã đạt cấp xóm cao nhất"
                  : `Còn ${formatCoins(progress.remaining)} Xu để lên cấp ${fund.data.spaceLevel + 1}`
              }
            />
            <span className={styles.levelNote}>
              {progress.remaining === null
                ? "Đã đạt cấp xóm cao nhất"
                : `Còn ${formatCoins(progress.remaining)} Xu để lên cấp ${fund.data.spaceLevel + 1}`}
            </span>
          </div>
          {member ? (
            <Button variant="primary" onClick={() => setContributing(true)}>
              Đóng góp
            </Button>
          ) : null}
        </section>
      ) : fund.isError ? (
        <p className={styles.error} role="alert">
          Không tải được quỹ xóm
        </p>
      ) : (
        <Skeleton variant="card" />
      )}
      <section className={styles.section} aria-label="Sổ quỹ">
        <h3 className={styles.heading}>Sổ quỹ</h3>
        <div className={styles.scroll}>
          {!member ? (
            <div className={styles.empty}>
              <EmptyState
                illustration={<Icon icon={Lock} />}
                message="Chỉ thành viên của xóm mới xem được sổ quỹ."
              />
            </div>
          ) : ledger.isError ? (
            <p className={styles.error} role="alert">
              Không tải được sổ quỹ
            </p>
          ) : ledger.isPending ? (
            <Skeleton variant="card" />
          ) : (
            <>
              <LedgerList entries={entries} showActor emptyMessage="Quỹ xóm chưa có dòng sổ nào" />
              {ledger.hasNextPage ? (
                <Button
                  className={styles.more}
                  variant="secondary"
                  size="sm"
                  loading={ledger.isFetchingNextPage}
                  onClick={() => void ledger.fetchNextPage()}
                >
                  Tải thêm
                </Button>
              ) : null}
            </>
          )}
        </div>
      </section>
      {member ? (
        <ContributeDialog
          spaceId={spaceId}
          balance={wallets.data?.coins ?? null}
          open={contributing}
          onOpenChange={setContributing}
        />
      ) : null}
    </div>
  );
}
