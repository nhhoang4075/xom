import { Logo } from "@xom/ui";
import { CatalogSection } from "./catalog-section.tsx";
import { DemoRow } from "./demo-row.tsx";

export function LogoSection() {
  return (
    <CatalogSection id="logo" title="Logo">
      <div className="catalog-stack">
        <DemoRow label="Màu">
          <Logo />
          <Logo size="lg" />
          <Logo wordmark={false} />
        </DemoRow>
        <DemoRow label="Một màu">
          <Logo variant="mono" />
          <Logo variant="mono" size="lg" />
        </DemoRow>
      </div>
    </CatalogSection>
  );
}
