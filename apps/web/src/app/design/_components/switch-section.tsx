import { Switch } from "@xom/ui";
import { CatalogSection } from "./catalog-section.tsx";

export function SwitchSection() {
  return (
    <CatalogSection id="switch" title="Công tắc" description="Dùng cho thay đổi có hiệu lực ngay.">
      <div className="catalog-toast-stack">
        <Switch label="Làm mờ nền" defaultChecked />
        <Switch label="Mở mic khi vào xóm" hint="Chỉ trên thiết bị này" />
        <Switch label="Tắt" disabled />
        <Switch label="Khoá phòng" defaultChecked loading />
      </div>
    </CatalogSection>
  );
}
