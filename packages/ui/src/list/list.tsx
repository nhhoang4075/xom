import type { HTMLAttributes, ReactNode } from "react";
import { classNames } from "#src/shared/class-names.ts";
import "./list.css";

export type ListProps = HTMLAttributes<HTMLUListElement>;

export function List({ className, ...rest }: ListProps) {
  return <ul {...rest} className={classNames("xom-list", className)} />;
}

export type ListRowProps = {
  title: string;
  badge?: ReactNode;
  description?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  actions?: ReactNode;
  onSelect?: () => void;
  disabled?: boolean;
  className?: string;
};

export function ListRow({
  title,
  badge,
  description,
  leading,
  trailing,
  actions,
  onSelect,
  disabled,
  className,
}: ListRowProps) {
  const main = (
    <>
      {leading}
      <span className="xom-list-text">
        <span className="xom-list-heading">
          <span className="xom-list-title">{title}</span>
          {badge}
        </span>
        {description ? <span className="xom-list-description">{description}</span> : null}
      </span>
    </>
  );

  return (
    <li
      className={classNames("xom-list-row", className)}
      data-lines={description ? 2 : 1}
      aria-disabled={disabled || undefined}
    >
      {onSelect ? (
        <button type="button" className="xom-list-main" onClick={onSelect} disabled={disabled}>
          {main}
        </button>
      ) : (
        <span className="xom-list-main">{main}</span>
      )}
      {trailing}
      {actions ? <span className="xom-list-actions">{actions}</span> : null}
    </li>
  );
}
