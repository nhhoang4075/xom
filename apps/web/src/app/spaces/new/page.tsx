"use client";

import type { Space } from "@xom/protocol";
import { useRouter } from "next/navigation";
import { useState } from "react";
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
      <main className={step === 1 ? page.page : `${page.page} ${styles.narrow}`}>
        <div className={page.stack}>
          <p className={page.eyebrow}>Tạo xóm · Bước {step} trên 3</p>
          {step === 1 ? <h1 className={page.title4xl}>Chọn một mẫu xóm</h1> : null}
        </div>
        <StepList current={step} />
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
      </main>
    </OutsideFrame>
  );
}
