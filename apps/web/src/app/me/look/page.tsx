"use client";

import page from "#src/components/page.module.css";
import { LookEditor } from "#src/components/wearable-shop/look-editor.tsx";
import { useRequireMe } from "#src/providers/auth.tsx";
import { LookHeader } from "./_components/look-header.tsx";

export default function LookPage() {
  const me = useRequireMe();

  if (!me) return <main className={page.loading}>Đang tải…</main>;

  return (
    <main className={page.page}>
      <LookHeader />
      <LookEditor saved={me.look} />
    </main>
  );
}
