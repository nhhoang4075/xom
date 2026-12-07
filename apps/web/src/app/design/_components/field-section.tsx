import { Field, TextareaField } from "@xom/ui";
import { CatalogSection } from "./catalog-section.tsx";

export function FieldSection() {
  return (
    <CatalogSection
      id="field"
      title="Ô nhập"
      description="Di chuột và bấm vào ô để xem viền và vòng focus. Ô có lỗi giữ viền đỏ khi focus."
    >
      <div className="catalog-grid">
        <Field label="Tên xóm" placeholder="Nhóm CTDL" />
        <Field
          label="Địa chỉ email"
          type="email"
          defaultValue="an@example.com"
          hint="Dùng để nhận link đăng nhập."
        />
        <Field
          label="Mã mời"
          defaultValue="xom-12"
          error="Mã mời này đã hết hạn. Hỏi người mời để lấy mã mới."
        />
        <TextareaField label="Giới thiệu" placeholder="Vài dòng về bạn" />
        <Field label="Số người tối đa" type="number" defaultValue={12} />
        <Field label="Tên phòng" defaultValue="Phòng họp A" disabled />
        <Field label="Tìm kiếm" hideLabel type="search" placeholder="Tìm người, phòng, tài liệu" />
      </div>
    </CatalogSection>
  );
}
