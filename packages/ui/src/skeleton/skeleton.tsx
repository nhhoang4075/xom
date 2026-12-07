"use client";

import { type HTMLAttributes, useEffect, useState } from "react";
import { classNames } from "#src/shared/class-names.ts";
import "./skeleton.css";

export const SKELETON_DELAY_MS = 300;

export type SkeletonProps = Omit<HTMLAttributes<HTMLSpanElement>, "children"> & {
  variant?: "line" | "card" | "tile";
};

export function Skeleton({ variant = "line", className, ...rest }: SkeletonProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), SKELETON_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <span
      {...rest}
      className={classNames("xom-skeleton", className)}
      data-variant={variant}
      data-visible={visible || undefined}
      aria-hidden="true"
    />
  );
}
