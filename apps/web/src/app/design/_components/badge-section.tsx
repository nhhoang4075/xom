import { Badge, type BadgeTone } from "@xom/ui";
import { CatalogSection } from "./catalog-section.tsx";
import { DemoRow } from "./demo-row.tsx";

const TONES: { tone: BadgeTone; label: string }[] = [
  { tone: "neutral", label: "Mặc định" },
  { tone: "accent", label: "Mới" },
  { tone: "success", label: "Đang diễn ra" },
  { tone: "warning", label: "Sắp hết hạn" },
  { tone: "danger", label: "Đã khoá" },
];

export function BadgeSection() {
  return (
    <CatalogSection
      id="badge"
      title="Badge"
      description="Nhãn chữ, số đếm (hiện 99+ khi lớn hơn 99) và chấm."
    >
      <div className="catalog-stack">
        <DemoRow label="Nhãn">
          {TONES.map(({ tone, label }) => (
            <Badge key={tone} tone={tone}>
              {label}
            </Badge>
          ))}
        </DemoRow>
        <DemoRow label="Số đếm: 3, 99, 120">
          {TONES.map(({ tone }) => (
            <Badge
              key={tone}
              variant="count"
              tone={tone}
              count={tone === "neutral" ? 3 : tone === "accent" ? 99 : 120}
            />
          ))}
        </DemoRow>
        <DemoRow label="Chấm">
          {TONES.map(({ tone, label }) => (
            <Badge key={tone} variant="dot" tone={tone} label={label} />
          ))}
        </DemoRow>
      </div>
    </CatalogSection>
  );
}
