import tokens from "@xom/ui/tokens.json";
import { tokenReference, tokenVariable } from "#src/lib/design/token-variables.ts";
import { CatalogSection } from "./catalog-section.tsx";

export function RadiusSection() {
  return (
    <CatalogSection id="radius" title="Bo góc">
      <ul className="catalog-tiles">
        {Object.entries(tokens.radius).map(([name, value]) => (
          <li key={name} className="catalog-tile">
            <span className="catalog-radius-box" style={{ borderRadius: tokenReference("radius", name) }} />
            <code>{tokenVariable("radius", name)}</code>
            <span className="catalog-muted">{value}</span>
          </li>
        ))}
      </ul>
    </CatalogSection>
  );
}
