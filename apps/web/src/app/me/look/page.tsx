"use client";

import page from "#src/components/page.module.css";
import { useRequireMe } from "#src/providers/auth.tsx";
import { LookEditor } from "./_components/look-editor.tsx";

export default function LookPage() {
  const me = useRequireMe();

  if (!me) return <main className={page.loading}>Đang tải…</main>;

  return (
    <main className={page.page}>
      <h1 className={page.title3xl}>Diện mạo</h1>
      <LookEditor saved={me.look} />
    </main>
  );
}
