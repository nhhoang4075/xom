import tokens from "@xom/ui/tokens.json";
import { tokenVariable } from "#src/lib/design/token-variables.ts";
import { CatalogSection } from "./catalog-section.tsx";
import { TokenSwatch } from "./token-swatch.tsx";

export function PaletteSection() {
  return (
    <CatalogSection
      id="palette"
      title="Bảng màu thô"
      description="Chỉ dùng để định nghĩa token ngữ nghĩa. Component không đọc trực tiếp các biến này."
    >
      <div className="catalog-stack">
        {Object.entries(tokens.palette).map(([hue, shades]) => (
          <div key={hue} className="catalog-palette-row">
            <h3 className="catalog-group-title">{hue}</h3>
            <ul className="catalog-palette-shades">
              {Object.entries(shades).map(([shade, value]) => (
                <li key={shade} className="catalog-palette-shade">
                  <TokenSwatch value={value} backdrop={tokens.color.light.surface} />
                  <code title={tokenVariable(`palette-${hue}`, shade)}>{shade}</code>
                  <span className="catalog-muted">{value}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </CatalogSection>
  );
}
