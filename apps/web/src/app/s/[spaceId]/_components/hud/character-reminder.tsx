"use client";

import { Button, Icon } from "@xom/ui";
import { UserRound, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { onboardingPath } from "#src/lib/onboarding.ts";
import { useLeaveGuard } from "#src/providers/leave-guard.tsx";
import styles from "./character-reminder.module.css";
import surface from "./hud-surface.module.css";

export const CHARACTER_REMINDER_MS = 10 * 60_000;

export function CharacterReminder({ spaceId, inSpace }: { spaceId: string; inSpace: boolean }) {
  const router = useRouter();
  const guardLeave = useLeaveGuard();
  const [entered, setEntered] = useState(inSpace);
  const [state, setState] = useState<"waiting" | "shown" | "closed">("waiting");

  useEffect(() => {
    if (inSpace) setEntered(true);
  }, [inSpace]);

  useEffect(() => {
    if (!entered) return;
    const timer = setTimeout(() => setState("shown"), CHARACTER_REMINDER_MS);
    return () => clearTimeout(timer);
  }, [entered]);

  if (state !== "shown") return null;

  return (
    <section className={`${surface.surface} ${styles.card}`} role="status" aria-label="Nhắc tạo nhân vật">
      <Icon icon={UserRound} size={24} />
      <span>Tạo nhân vật của bạn</span>
      <Button
        size="sm"
        variant="accent"
        onClick={() => guardLeave(() => router.push(onboardingPath(`/s/${spaceId}`)))}
      >
        Tạo nhân vật
      </Button>
      <Button
        variant="icon"
        size="sm"
        shape="pill"
        aria-label="Đóng"
        tooltip="Đóng"
        onClick={() => setState("closed")}
      >
        <Icon icon={X} size={16} />
      </Button>
    </section>
  );
}
