import tokens from "@xom/ui/tokens.json";
import { tokenVariable } from "#src/lib/design/token-variables.ts";
import { CatalogSection } from "./catalog-section.tsx";

type TokenGroupTable = {
  title: string;
  group: string;
  values: Record<string, string | number>;
};

const TABLES: TokenGroupTable[] = [
  { title: "Làm mờ", group: "blur", values: tokens.blur },
  { title: "Độ mờ đục", group: "opacity", values: tokens.opacity },
  { title: "Lớp (z-index)", group: "z", values: tokens.z },
  { title: "Điểm ngắt", group: "breakpoint", values: tokens.breakpoint },
  { title: "Kích thước", group: "size", values: tokens.size },
  { title: "Thời lượng chuyển động", group: "duration", values: tokens.motion.duration },
  { title: "Đường cong chuyển động", group: "ease", values: tokens.motion.easing },
];

export function OtherTokensSection() {
  return (
    <CatalogSection id="other" title="Token khác">
      <div className="catalog-grid">
        {TABLES.map(({ title, group, values }) => (
          <table key={group} className="catalog-table">
            <caption className="catalog-group-title">{title}</caption>
            <thead>
              <tr>
                <th scope="col">Token</th>
                <th scope="col">Giá trị</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(values).map(([name, value]) => (
                <tr key={name}>
                  <th scope="row">
                    <code>{tokenVariable(group, name)}</code>
                  </th>
                  <td className="catalog-muted">{String(value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </div>
    </CatalogSection>
  );
}
