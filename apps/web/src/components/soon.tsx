"use client";

import { Tooltip } from "@xom/ui";
import type { ReactNode } from "react";
import styles from "./soon.module.css";

export const SOON_LABEL = "Sắp có";

export function Soon({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <Tooltip content={SOON_LABEL}>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: disabled controls cannot take focus, so the wrapper shows the tooltip */}
      <span tabIndex={0} className={className ? `${styles.soon} ${className}` : styles.soon}>
        {children}
      </span>
    </Tooltip>
  );
}
