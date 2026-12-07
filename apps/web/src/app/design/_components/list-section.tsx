"use client";

import { Badge, Button, List, ListRow, ProfilePhoto } from "@xom/ui";
import { CatalogSection } from "./catalog-section.tsx";

const noop = () => {};

export function ListSection() {
  return (
    <CatalogSection
      id="list"
      title="Danh sách"
      description="Hàng cao 40 px, hoặc 56 px khi có dòng phụ. Hành động phụ hiện khi di chuột hoặc focus."
    >
      <div className="catalog-toast-stack">
        <List aria-label="Mẫu danh sách">
          <ListRow title="Quỹ xóm" onSelect={noop} />
          <ListRow
            title="Hà"
            description="Phòng họp A"
            leading={<ProfilePhoto userId="demo-4" name="Hà" size={32} presence="online" />}
            trailing={<Badge tone="accent">Quản lý</Badge>}
          />
          <ListRow
            title="Minh"
            description="Đang tập trung"
            leading={<ProfilePhoto userId="demo-7" name="Minh" size={32} />}
            actions={<Button size="sm">Đi tới</Button>}
            onSelect={noop}
          />
          <ListRow title="Đã tắt" onSelect={noop} disabled />
        </List>
      </div>
    </CatalogSection>
  );
}
