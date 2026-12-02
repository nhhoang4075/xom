import { Button, type LabelledButtonVariant } from "@xom/ui";
import { CatalogSection } from "./catalog-section.tsx";
import { DemoRow } from "./demo-row.tsx";

const VARIANTS: { variant: LabelledButtonVariant; label: string }[] = [
  { variant: "primary", label: "Bắt đầu" },
  { variant: "accent", label: "Mời" },
  { variant: "secondary", label: "Huỷ" },
  { variant: "ghost", label: "Đóng" },
  { variant: "danger", label: "Xoá tài liệu" },
];

const closeIcon = (
  <svg
    viewBox="0 0 16 16"
    width="16"
    height="16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.75"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <path d="M4 4l8 8M12 4l-8 8" />
  </svg>
);

export function ButtonSection() {
  return (
    <CatalogSection
      id="button"
      title="Nút"
      description="Di chuột, nhấn giữ và dùng phím Tab để xem trạng thái hover, nhấn và focus."
    >
      <div className="catalog-stack">
        <DemoRow label="Mặc định">
          {VARIANTS.map(({ variant, label }) => (
            <Button key={variant} variant={variant}>
              {label}
            </Button>
          ))}
        </DemoRow>
        <DemoRow label="Tắt">
          {VARIANTS.map(({ variant, label }) => (
            <Button key={variant} variant={variant} disabled>
              {label}
            </Button>
          ))}
        </DemoRow>
        <DemoRow label="Đang tải">
          {VARIANTS.map(({ variant, label }) => (
            <Button key={variant} variant={variant} loading>
              {label}
            </Button>
          ))}
        </DemoRow>
        <DemoRow label="Cỡ 32, 36, 44">
          <Button variant="primary" size="sm">
            Nhỏ
          </Button>
          <Button variant="primary" size="md">
            Vừa
          </Button>
          <Button variant="primary" size="lg">
            Lớn
          </Button>
        </DemoRow>
        <DemoRow label="Bo tròn (HUD)">
          <Button variant="secondary" shape="pill">
            Khoá phòng
          </Button>
          <Button variant="accent" shape="pill">
            Xin vào
          </Button>
        </DemoRow>
        <DemoRow label="Chỉ có icon">
          <Button variant="icon" size="sm" aria-label="Đóng">
            {closeIcon}
          </Button>
          <Button variant="icon" aria-label="Đóng">
            {closeIcon}
          </Button>
          <Button variant="icon" size="lg" aria-label="Đóng">
            {closeIcon}
          </Button>
          <Button variant="icon" aria-label="Đóng" disabled>
            {closeIcon}
          </Button>
        </DemoRow>
      </div>
    </CatalogSection>
  );
}
