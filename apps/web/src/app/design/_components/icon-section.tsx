import { Icon, type IconSize } from "@xom/ui";
import { Calendar, Lock, Mic } from "lucide-react";
import { CatalogSection } from "./catalog-section.tsx";
import { DemoRow } from "./demo-row.tsx";

const SIZES: IconSize[] = [16, 20, 24];

export function IconSection() {
  return (
    <CatalogSection id="icon" title="Biểu tượng" description="Lucide, nét 1,75, theo màu chữ.">
      <div className="catalog-stack">
        {SIZES.map((size) => (
          <DemoRow key={size} label={`${size} px`}>
            <Icon icon={Mic} size={size} />
            <Icon icon={Lock} size={size} />
            <Icon icon={Calendar} size={size} />
          </DemoRow>
        ))}
      </div>
    </CatalogSection>
  );
}
