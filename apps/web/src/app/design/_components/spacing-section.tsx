import tokens from "@xom/ui/tokens.json";
import { tokenReference, tokenVariable } from "#src/lib/design/token-variables.ts";
import { CatalogSection } from "./catalog-section.tsx";

export function SpacingSection() {
  return (
    <CatalogSection id="space" title="Khoảng cách" description="Lưới 4 px.">
      <ul className="catalog-list">
        {Object.entries(tokens.space).map(([name, value]) => (
          <li key={name} className="catalog-scale-row">
            <code>{tokenVariable("space", name)}</code>
            <span className="catalog-muted">{value}</span>
            <span className="catalog-space-bar" style={{ width: tokenReference("space", name) }} />
          </li>
        ))}
      </ul>
    </CatalogSection>
  );
}
