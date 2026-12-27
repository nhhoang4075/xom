"use client";

import page from "#src/components/page.module.css";
import { useRequireMe } from "#src/providers/auth.tsx";
import { OnboardingFlow } from "./_components/onboarding-flow.tsx";

export default function OnboardingPage() {
  const me = useRequireMe();

  if (!me) return <main className={page.loading}>Đang tải…</main>;

  return <OnboardingFlow me={me} />;
}
