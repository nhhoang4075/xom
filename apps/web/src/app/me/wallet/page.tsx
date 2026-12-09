"use client";

import page from "#src/components/page.module.css";
import { useRequireMe } from "#src/providers/auth.tsx";
import { LedgerList } from "./_components/ledger-list.tsx";
import { WalletSummary } from "./_components/wallet-summary.tsx";
import styles from "./page.module.css";

export default function WalletPage() {
  const me = useRequireMe();

  if (!me) return <main className={page.loading}>Đang tải…</main>;

  return (
    <main className={`${page.page} ${styles.narrow}`}>
      <h1 className={page.title3xl}>Ví của tôi</h1>
      <WalletSummary userId={me.userId} />
      <LedgerList userId={me.userId} />
    </main>
  );
}
