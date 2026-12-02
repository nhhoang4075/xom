import { BadgeSection } from "./badge-section.tsx";
import { ButtonSection } from "./button-section.tsx";
import { CardSection } from "./card-section.tsx";
import { FieldSection } from "./field-section.tsx";
import { OtherTokensSection } from "./other-tokens-section.tsx";
import { PaletteSection } from "./palette-section.tsx";
import { RadiusSection } from "./radius-section.tsx";
import { SemanticColorsSection } from "./semantic-colors-section.tsx";
import { ShadowSection } from "./shadow-section.tsx";
import { SpacingSection } from "./spacing-section.tsx";
import { ThemeSwitch } from "./theme-switch.tsx";
import { ToastSection } from "./toast-section.tsx";
import { TypeScaleSection } from "./type-scale-section.tsx";
import "./design-catalog.css";

const CONTENTS = [
  { id: "palette", label: "Bảng màu thô" },
  { id: "colors", label: "Màu ngữ nghĩa" },
  { id: "type", label: "Chữ" },
  { id: "space", label: "Khoảng cách" },
  { id: "radius", label: "Bo góc" },
  { id: "shadow", label: "Đổ bóng" },
  { id: "other", label: "Token khác" },
  { id: "button", label: "Nút" },
  { id: "badge", label: "Badge" },
  { id: "card", label: "Thẻ và khay" },
  { id: "field", label: "Ô nhập" },
  { id: "toast", label: "Toast" },
];

export function DesignCatalog() {
  return (
    <main className="catalog">
      <header className="catalog-header">
        <h1 className="catalog-title">Danh mục thiết kế</h1>
        <p className="catalog-lead">
          Token và component dùng chung của Xóm, đọc trực tiếp từ packages/ui. Trang này chỉ có khi chạy bản
          phát triển.
        </p>
        <ThemeSwitch />
        <nav aria-label="Mục lục">
          <ul className="catalog-contents">
            {CONTENTS.map(({ id, label }) => (
              <li key={id}>
                <a href={`#${id}`}>{label}</a>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <PaletteSection />
      <SemanticColorsSection />
      <TypeScaleSection />
      <SpacingSection />
      <RadiusSection />
      <ShadowSection />
      <OtherTokensSection />
      <ButtonSection />
      <BadgeSection />
      <CardSection />
      <FieldSection />
      <ToastSection />
    </main>
  );
}
