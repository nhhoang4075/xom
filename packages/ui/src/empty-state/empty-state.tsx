import type { ReactNode } from "react";
import { Button } from "#src/button/button.tsx";
import { classNames } from "#src/shared/class-names.ts";
import "./empty-state.css";

export type EmptyStateProps = {
  illustration: ReactNode;
  message: string;
  action?: { label: string; onClick: () => void; loading?: boolean };
  className?: string;
};

export function EmptyState({ illustration, message, action, className }: EmptyStateProps) {
  return (
    <div className={classNames("xom-empty", className)}>
      <div className="xom-empty-illustration" aria-hidden="true">
        {illustration}
      </div>
      <p className="xom-empty-message">{message}</p>
      {action ? (
        <Button loading={action.loading} onClick={action.onClick}>
          {action.label}
        </Button>
      ) : null}
    </div>
  );
}
