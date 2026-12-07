"use client";

import { EmptyState, Icon } from "@xom/ui";
import { FolderOpen } from "lucide-react";
import { CatalogSection } from "./catalog-section.tsx";

export function EmptyStateSection() {
  return (
    <CatalogSection id="empty-state" title="Trạng thái trống">
      <EmptyState
        illustration={<Icon icon={FolderOpen} size={24} />}
        message="Kệ còn trống. Tải tài liệu đầu tiên lên."
        action={{ label: "Tải lên", onClick: () => {} }}
      />
    </CatalogSection>
  );
}
