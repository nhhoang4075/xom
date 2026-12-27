import type { ReactNode } from "react";
import { SpaceEntryGate } from "./_components/space-entry-gate.tsx";

export default function SpaceLayout({ children }: { children: ReactNode }) {
  return <SpaceEntryGate>{children}</SpaceEntryGate>;
}
