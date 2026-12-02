import type { ReactNode } from "react";

export type DemoRowProps = {
  label: string;
  children: ReactNode;
};

export function DemoRow({ label, children }: DemoRowProps) {
  return (
    <div className="catalog-demo-row">
      <span className="catalog-demo-label">{label}</span>
      <div className="catalog-demo-items">{children}</div>
    </div>
  );
}
