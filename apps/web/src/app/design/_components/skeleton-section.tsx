import { Skeleton } from "@xom/ui";
import { CatalogSection } from "./catalog-section.tsx";

export function SkeletonSection() {
  return (
    <CatalogSection id="skeleton" title="Khung chờ" description="Chỉ hiện sau 300 ms chờ.">
      <div className="catalog-toast-stack">
        <Skeleton />
        <Skeleton variant="card" />
        <Skeleton variant="tile" />
      </div>
    </CatalogSection>
  );
}
