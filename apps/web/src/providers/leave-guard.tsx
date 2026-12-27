"use client";

import { ConfirmDialog } from "@xom/ui";
import { useRouter } from "next/navigation";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { leavesSpace } from "#src/lib/world/leave-space.ts";

type LeaveGuard = (proceed: () => void) => void;

const LeaveGuardContext = createContext<LeaveGuard>((proceed) => proceed());

export function useLeaveGuard(): LeaveGuard {
  return useContext(LeaveGuardContext);
}

export function LeaveGuardProvider({
  spaceId,
  isFocusing,
  children,
}: {
  spaceId: string;
  isFocusing: () => boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<{ proceed: () => void } | null>(null);

  const confirmed = useRef(false);

  const guard = useCallback<LeaveGuard>(
    (proceed) => {
      if (isFocusing()) setPending({ proceed });
      else proceed();
    },
    [isFocusing],
  );

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target === "_blank") return;
      if (!isFocusing() || !leavesSpace(anchor.href, window.location.href, spaceId)) return;
      event.preventDefault();
      const href = anchor.href.slice(window.location.origin.length);
      setPending({ proceed: () => router.push(href) });
    };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (isFocusing()) event.preventDefault();
    };
    const onTraverse = (event: NavigateEvent) => {
      if (event.navigationType !== "traverse" || !event.cancelable || confirmed.current) return;
      if (!isFocusing() || !leavesSpace(event.destination.url, window.location.href, spaceId)) return;
      event.preventDefault();
      const { key } = event.destination;
      setPending({
        proceed: () => {
          confirmed.current = true;
          window.navigation.traverseTo(key);
        },
      });
    };
    document.addEventListener("click", onClick, true);
    window.navigation?.addEventListener("navigate", onTraverse);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.navigation?.removeEventListener("navigate", onTraverse);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [isFocusing, router, spaceId]);

  return (
    <LeaveGuardContext value={guard}>
      {children}
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        title="Chuyển trang khi đang tập trung?"
        description="Phiên tập trung sẽ kết thúc. Thời gian đã tập trung vẫn được tính."
        confirmLabel="Chuyển trang"
        cancelLabel="Ở lại"
        onConfirm={() => {
          setPending(null);
          pending?.proceed();
        }}
      />
    </LeaveGuardContext>
  );
}
