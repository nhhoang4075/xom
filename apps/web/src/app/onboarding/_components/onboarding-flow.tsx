"use client";

import type { Me } from "@xom/protocol";
import { Button, Logo } from "@xom/ui";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import page from "#src/components/page.module.css";
import { onboardingNext } from "#src/lib/onboarding.ts";
import { CharacterStep } from "./character-step.tsx";
import { NameStep } from "./name-step.tsx";
import styles from "./onboarding-flow.module.css";
import { PhotoStep } from "./photo-step.tsx";
import { StepProgress } from "./step-progress.tsx";

export function OnboardingFlow({ me }: { me: Me }) {
  const router = useRouter();
  const [next] = useState(() => onboardingNext(window.location.search));
  const [alreadyDone] = useState(!me.needsOnboarding);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [look, setLook] = useState(me.look);
  const destination = next ?? "/home";

  useEffect(() => {
    if (alreadyDone) router.replace(destination);
  }, [alreadyDone, destination, router]);

  if (alreadyDone) return <main className={page.loading}>Đang tải…</main>;

  return (
    <main className={`${page.page} ${step === 2 ? "" : styles.narrow}`}>
      <header className={styles.header}>
        <div className={page.between}>
          <Logo />
          {next && me.needsOnboarding ? (
            <Button variant="ghost" onClick={() => router.replace(next)}>
              Để sau
            </Button>
          ) : null}
        </div>
        <StepProgress current={step} />
      </header>
      {step === 1 ? <NameStep me={me} onDone={() => setStep(2)} /> : null}
      {step === 2 ? (
        <CharacterStep look={look} onChange={setLook} onBack={() => setStep(1)} onDone={() => setStep(3)} />
      ) : null}
      {step === 3 ? (
        <PhotoStep me={me} onBack={() => setStep(2)} onDone={() => router.replace(destination)} />
      ) : null}
    </main>
  );
}
