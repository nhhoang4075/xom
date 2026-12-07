"use client";

import type { Space } from "@xom/protocol";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { OutsideFrame } from "#src/components/outside-frame.tsx";
import { useRequireMe } from "#src/providers/auth.tsx";
import { useToast } from "#src/providers/toast.tsx";
import { DetailsStep } from "./_components/details-step.tsx";
import { InviteStep } from "./_components/invite-step.tsx";
import { StepList } from "./_components/step-list.tsx";
import { TemplateStep } from "./_components/template-step.tsx";
import { SPACE_TEMPLATES } from "./_components/templates.ts";
import styles from "./page.module.css";

export default function NewSpacePage() {
  const me = useRequireMe();
  const router = useRouter();
  const { toast } = useToast();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [templateKey, setTemplateKey] = useState(SPACE_TEMPLATES[0].templateKey);
  const [space, setSpace] = useState<Space | null>(null);

  if (!me) return <main className={styles.loading}>Đang tải…</main>;

  function enter(spaceId: string) {
    toast.success("Xóm đã sẵn sàng. Đi tới tủ tài liệu ở sảnh để bắt đầu chia sẻ");
    router.push(`/s/${spaceId}`);
  }

  return (
    <OutsideFrame>
      <main className={styles.main}>
        <h1 className={styles.title}>Tạo xóm</h1>
        <StepList current={step} />
        {step === 1 ? (
          <TemplateStep selected={templateKey} onSelect={setTemplateKey} onNext={() => setStep(2)} />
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
