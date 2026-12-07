import type { ReactNode } from "react";
import { OutsideFrame } from "#src/components/outside-frame.tsx";

export default function ProfileLayout({ children }: { children: ReactNode }) {
  return <OutsideFrame>{children}</OutsideFrame>;
}
