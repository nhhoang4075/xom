import { Tabs } from "@xom/ui";
import { CatalogSection } from "./catalog-section.tsx";

const ITEMS = [
  { value: "posts", label: "Bài đăng", content: "Chưa có bài đăng." },
  { value: "spaces", label: "Xóm", content: "Danh sách xóm." },
  { value: "items", label: "Bộ sưu tập", content: "Danh sách đồ." },
  { value: "off", label: "Đã tắt", content: "", disabled: true },
];

export function TabsSection() {
  return (
    <CatalogSection id="tabs" title="Tab" description="Phím mũi tên trái, phải để chuyển.">
      <div className="catalog-grid">
        <Tabs label="Hồ sơ" items={ITEMS} />
        <Tabs label="Bảng bên" items={ITEMS} variant="pill" />
      </div>
    </CatalogSection>
  );
}
