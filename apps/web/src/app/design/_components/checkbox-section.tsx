import { Checkbox } from "@xom/ui";
import { CatalogSection } from "./catalog-section.tsx";

export function CheckboxSection() {
  return (
    <CatalogSection id="checkbox" title="Ô đánh dấu" description="Dùng trong biểu mẫu có nút Lưu.">
      <div className="catalog-grid">
        <Checkbox label="Nhớ lựa chọn" defaultChecked />
        <Checkbox label="Không nhớ" />
        <Checkbox label="Có lỗi" error="Cần chọn ô này để tiếp tục." />
        <Checkbox label="Tắt" disabled />
        <Checkbox label="Tắt, đã chọn" disabled defaultChecked />
      </div>
    </CatalogSection>
  );
}
