"use client";

import { Select } from "@xom/ui";
import { CatalogSection } from "./catalog-section.tsx";

const CAMERAS = [
  { value: "built-in", label: "FaceTime HD Camera" },
  { value: "long", label: "Micro MacBook Air (thiết bị tích hợp sẵn, dùng cho cả phòng họp)" },
  { value: "none", label: "Không có thiết bị", disabled: true },
];

export function SelectSection() {
  return (
    <CatalogSection
      id="select"
      title="Chọn một mục"
      description="Một dòng, nhãn dài bị cắt bằng dấu ba chấm. Trong hàng cài đặt rộng 240 px."
    >
      <div className="catalog-grid">
        <Select label="Camera" options={CAMERAS} defaultValue="built-in" />
        <Select label="Trong hàng cài đặt" options={CAMERAS} defaultValue="long" width="setting" />
        <Select label="Chưa chọn" options={CAMERAS} placeholder="Chọn camera" />
        <Select label="Có lỗi" options={CAMERAS} error="Chưa kết nối được camera. Thử thiết bị khác." />
        <Select label="Tắt" options={CAMERAS} defaultValue="built-in" disabled />
        <Select label="Đang tải" options={CAMERAS} defaultValue="built-in" loading />
      </div>
    </CatalogSection>
  );
}
