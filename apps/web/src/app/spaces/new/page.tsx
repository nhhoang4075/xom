"use client";

import type { Space } from "@xom/protocol";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { OfficeTour, type TourStop } from "#src/components/office-tour.tsx";
import { OutsideFrame } from "#src/components/outside-frame.tsx";
import page from "#src/components/page.module.css";
import { useRequireMe } from "#src/providers/auth.tsx";
import { useToast } from "#src/providers/toast.tsx";
import { DetailsStep } from "./_components/details-step.tsx";
import { InviteStep } from "./_components/invite-step.tsx";
import { StepList } from "./_components/step-list.tsx";
import { TemplateStep } from "./_components/template-step.tsx";
import styles from "./page.module.css";

export default function NewSpacePage() {
  const me = useRequireMe();
  const router = useRouter();
  const { toast } = useToast();
  const [place, setPlace] = useState<TourStop>("may");
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [templateKey, setTemplateKey] = useState<string>("team_office");
  const [space, setSpace] = useState<Space | null>(null);

  if (!me) return <main className={page.loading}>Đang tải…</main>;

  function enter(spaceId: string) {
    toast.success("Xóm đã sẵn sàng");
    router.push(`/s/${spaceId}/prejoin`);
  }

  return (
    <OutsideFrame>
      <main className={`${page.page} ${styles.wizard}`}>
        <header className={styles.header}>
          <h1 className={page.title3xl}>Tạo xóm</h1>
          <StepList current={step} />
        </header>
        <div className={styles.layout}>
          <div className={styles.preview} data-step={step}>
            <OfficeTour compact place={place} setPlace={setPlace} />
          </div>
          <section className={styles.panel}>
            <h2 className={page.title2xl} aria-live="polite">
              {step === 1 ? "Chọn mẫu xóm" : step === 2 ? "Thông tin xóm" : "Mời mọi người vào xóm"}
            </h2>
            {step === 1 ? (
              <TemplateStep
                selected={templateKey}
                onSelect={setTemplateKey}
                onCancel={() => router.push("/home")}
                onNext={() => setStep(2)}
              />
            ) : null}
            <div hidden={step !== 2}>
              <DetailsStep
                templateKey={templateKey}
                onBack={() => setStep(1)}
                onCreated={(created) => {
                  setSpace(created);
                  setStep(3);
                }}
              />
            </div>
            {step === 3 && space ? (
              <InviteStep spaceId={space.spaceId} onDone={() => enter(space.spaceId)} />
            ) : null}
          </section>
        </div>
      </main>
    </OutsideFrame>
  );
}
