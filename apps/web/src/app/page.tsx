"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { OutsideFrame } from "#src/components/outside-frame.tsx";
import page from "#src/components/page.module.css";
import { useAuth } from "#src/providers/auth.tsx";
import { Landing } from "./_components/landing.tsx";

export default function RootPage() {
  const { me } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (me?.email) router.replace("/home");
  }, [me, router]);

  if (me === undefined || me?.email) return <main className={page.loading}>Đang tải…</main>;

  return (
    <OutsideFrame>
      <Landing />
    </OutsideFrame>
  );
}
