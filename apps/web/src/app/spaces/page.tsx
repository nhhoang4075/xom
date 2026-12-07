"use client";

import { OutsideFrame } from "#src/components/outside-frame.tsx";
import page from "#src/components/page.module.css";
import { useRequireMe } from "#src/providers/auth.tsx";
import { Explore } from "./_components/explore.tsx";

export default function ExplorePage() {
  const me = useRequireMe();

  if (!me) return <main className={page.loading}>Đang tải…</main>;

  return (
    <OutsideFrame>
      <Explore />
    </OutsideFrame>
  );
}
