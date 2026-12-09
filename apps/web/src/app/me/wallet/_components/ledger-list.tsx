"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { Button, Card, CardTray, EmptyState, Icon, Skeleton } from "@xom/ui";
import { ReceiptText } from "lucide-react";
import { useState } from "react";
import { FormError } from "#src/components/form-message.tsx";
import page from "#src/components/page.module.css";
import { api } from "#src/lib/api/endpoints.ts";
import { ledgerReasonLabel } from "#src/lib/wallet/ledger-reason-label.ts";
import styles from "./ledger-list.module.css";

type Currency = "coin" | "xp";

const TABS: { currency: Currency; label: string }[] = [
  { currency: "coin", label: "Xu" },
  { currency: "xp", label: "XP" },
];

const number = new Intl.NumberFormat("vi-VN");
const when = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" });

export function LedgerList({ userId }: { userId: string }) {
  const [currency, setCurrency] = useState<Currency>("coin");
  const ledger = useInfiniteQuery({
    queryKey: ["me", "ledger", userId, currency],
    queryFn: ({ pageParam }) => api.myLedger({ currency, cursor: pageParam, limit: 20 }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 0,
    retry: 1,
  });
  const items = ledger.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <section className={styles.section} aria-label="Sổ">
      <div className={styles.head}>
        <span className={page.eyebrow}>Sổ</span>
        <div className={styles.tabs} role="tablist">
          {TABS.map((tab) => (
            <button
              key={tab.currency}
              type="button"
              role="tab"
              aria-selected={currency === tab.currency}
              className={styles.tab}
              data-on={currency === tab.currency}
              onClick={() => setCurrency(tab.currency)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>
      {ledger.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </>
      ) : null}
      {ledger.isError ? (
        <>
          <FormError>Không tải được sổ</FormError>
          <Button loading={ledger.isFetching} onClick={() => void ledger.refetch()}>
            Thử lại
          </Button>
        </>
      ) : null}
      {ledger.isSuccess && items.length === 0 ? (
        <EmptyState illustration={<Icon icon={ReceiptText} size={24} />} message="Chưa có dòng sổ nào" />
      ) : null}
      {items.length > 0 ? (
        <CardTray>
          <Card>
            <ul className={styles.list}>
              {items.map((entry) => (
                <li key={entry.ledgerEntryId} className={styles.row}>
                  <div className={styles.what}>
                    <span className={styles.reason}>{ledgerReasonLabel(entry.reason)}</span>
                    <time className={styles.time} dateTime={entry.createdAt}>
                      {when.format(new Date(entry.createdAt))}
                    </time>
                  </div>
                  <div className={styles.amount}>
                    <strong data-sign={entry.delta > 0 ? "plus" : "minus"}>
                      {entry.delta > 0 ? "+" : "−"}
                      {number.format(Math.abs(entry.delta))}
                    </strong>
                    <span className={styles.time}>còn {number.format(entry.balanceAfter)}</span>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </CardTray>
      ) : null}
      {ledger.hasNextPage ? (
        <Button loading={ledger.isFetchingNextPage} onClick={() => void ledger.fetchNextPage()}>
          Xem thêm
        </Button>
      ) : null}
    </section>
  );
}
