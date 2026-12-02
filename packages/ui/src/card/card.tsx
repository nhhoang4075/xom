import type { HTMLAttributes } from "react";
import { classNames } from "#src/shared/class-names.ts";
import "./card.css";

export type CardPadding = "none" | "md" | "lg";
export type CardElement = "div" | "section" | "article" | "aside";

export type CardProps = HTMLAttributes<HTMLElement> & {
  as?: CardElement;
  padding?: CardPadding;
};

export function Card({ as: Element = "div", padding = "lg", className, ...rest }: CardProps) {
  return <Element {...rest} className={classNames("xom-card", className)} data-padding={padding} />;
}

export type CardTrayProps = HTMLAttributes<HTMLDivElement>;

export function CardTray({ className, ...rest }: CardTrayProps) {
  return <div {...rest} className={classNames("xom-card-tray", className)} />;
}
