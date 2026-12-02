import type { ReactNode } from "react";

export type CatalogSectionProps = {
  id: string;
  title: string;
  description?: string;
  children: ReactNode;
};

export function CatalogSection({ id, title, description, children }: CatalogSectionProps) {
  return (
    <section id={id} className="catalog-section" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="catalog-section-title">
        {title}
      </h2>
      {description ? <p className="catalog-section-description">{description}</p> : null}
      {children}
    </section>
  );
}
