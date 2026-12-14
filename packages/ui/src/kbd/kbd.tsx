import type { ComponentPropsWithoutRef } from "react";
import { classNames } from "#src/shared/class-names.ts";
import "./kbd.css";

export type KbdProps = ComponentPropsWithoutRef<"kbd">;

export function Kbd({ className, ...rest }: KbdProps) {
  return <kbd {...rest} className={classNames("xom-kbd", className)} />;
}
