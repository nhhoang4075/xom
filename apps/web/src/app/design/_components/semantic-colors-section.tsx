import tokens from "@xom/ui/tokens.json";
import { tokenVariable } from "#src/lib/design/token-variables.ts";
import { CatalogSection } from "./catalog-section.tsx";
import { TokenSwatch } from "./token-swatch.tsx";

export function SemanticColorsSection() {
  const dark: Record<string, string> = tokens.color.dark;
  return (
    <CatalogSection
      id="colors"
      title="Màu ngữ nghĩa"
      description="Giá trị sáng và tối đọc từ tokens.json, vẽ trên nền của chính theme đó."
    >
      <table className="catalog-table">
        <thead>
          <tr>
            <th scope="col">Token</th>
            <th scope="col">Sáng</th>
            <th scope="col">Tối</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(tokens.color.light).map(([name, light]) => {
            const darkValue = dark[name] ?? "";
            return (
              <tr key={name}>
                <th scope="row">
                  <code>{tokenVariable("color", name)}</code>
                </th>
                <td>
                  <span className="catalog-swatch-cell">
                    <TokenSwatch value={light} backdrop={tokens.color.light.bg} />
                    <span className="catalog-muted">{light}</span>
                  </span>
                </td>
                <td>
                  <span className="catalog-swatch-cell">
                    <TokenSwatch value={darkValue} backdrop={tokens.color.dark.bg} />
                    <span className="catalog-muted">{darkValue}</span>
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </CatalogSection>
  );
}
