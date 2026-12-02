import tokens from "@xom/ui/tokens.json";
import { tokenReference, tokenVariable } from "#src/lib/design/token-variables.ts";
import { CatalogSection } from "./catalog-section.tsx";

export function ShadowSection() {
  const dark: Record<string, string> = tokens.shadow.dark;
  return (
    <CatalogSection
      id="shadow"
      title="Đổ bóng"
      description="Ô mẫu dùng theme đang bật; giá trị sáng và tối đọc từ tokens.json."
    >
      <ul className="catalog-tiles catalog-shadow-tiles">
        {Object.entries(tokens.shadow.light).map(([name, light]) => (
          <li key={name} className="catalog-tile">
            <span className="catalog-shadow-box" style={{ boxShadow: tokenReference("shadow", name) }} />
            <code>{tokenVariable("shadow", name)}</code>
            <span className="catalog-muted">Sáng: {light}</span>
            <span className="catalog-muted">Tối: {dark[name]}</span>
          </li>
        ))}
      </ul>
    </CatalogSection>
  );
}
