import { RadioGroup } from "@xom/ui";
import { CatalogSection } from "./catalog-section.tsx";

const OPTIONS = [
  { value: "ask", label: "Hỏi mỗi lần" },
  { value: "always", label: "Luôn nhập" },
];

export function RadioGroupSection() {
  return (
    <CatalogSection id="radio" title="Nút chọn một">
      <div className="catalog-grid">
        <RadioGroup label="Nhịp chung" options={OPTIONS} defaultValue="ask" />
        <RadioGroup label="Tắt" options={OPTIONS} defaultValue="always" disabled />
        <RadioGroup label="Có lỗi" options={OPTIONS} error="Chọn một mục." />
      </div>
    </CatalogSection>
  );
}
