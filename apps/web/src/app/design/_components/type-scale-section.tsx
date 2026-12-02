import tokens from "@xom/ui/tokens.json";
import { tokenReference, tokenVariable } from "#src/lib/design/token-variables.ts";
import { CatalogSection } from "./catalog-section.tsx";

const SAMPLE_TEXT = "Xóm của chúng mình: Ấ Ầ Ẩ Ẫ Ậ Ổ Ữ";

export function TypeScaleSection() {
  return (
    <CatalogSection id="type" title="Chữ" description="Ba họ chữ, ba độ đậm và thang cỡ từ 2xs đến 6xl.">
      <div className="catalog-stack">
        <ul className="catalog-list">
          {(["sans", "serif", "mono"] as const).map((family) => (
            <li key={family} className="catalog-type-row">
              <code>{tokenVariable("font", family)}</code>
              <span style={{ fontFamily: tokenReference("font", family), fontSize: "var(--xom-text-lg)" }}>
                {SAMPLE_TEXT}
              </span>
              <span className="catalog-muted">{tokens.font[family]}</span>
            </li>
          ))}
        </ul>
        <ul className="catalog-list">
          {Object.entries(tokens.font.weight).map(([weight, value]) => (
            <li key={weight} className="catalog-type-row">
              <code>{tokenVariable("font-weight", weight)}</code>
              <span
                style={{ fontWeight: tokenReference("font-weight", weight), fontSize: "var(--xom-text-lg)" }}
              >
                {SAMPLE_TEXT}
              </span>
              <span className="catalog-muted">{value}</span>
            </li>
          ))}
        </ul>
        <ul className="catalog-list">
          {Object.entries(tokens.text).map(([name, scale]) => (
            <li key={name} className="catalog-type-row">
              <code>{tokenVariable("text", name)}</code>
              <span
                style={{
                  fontSize: tokenReference("text", name),
                  lineHeight: tokenReference("text", `${name}-lh`),
                  letterSpacing: tokenReference("text", `${name}-tracking`),
                  ...(name === "eyebrow"
                    ? { fontFamily: "var(--xom-font-mono)", textTransform: "uppercase" }
                    : {}),
                }}
              >
                {SAMPLE_TEXT}
              </span>
              <span className="catalog-muted">
                {scale.size} / {scale.lineHeight} / {scale.tracking}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </CatalogSection>
  );
}
