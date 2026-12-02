import { Badge, Card, CardTray } from "@xom/ui";
import { CatalogSection } from "./catalog-section.tsx";
import { DemoRow } from "./demo-row.tsx";

export function CardSection() {
  return (
    <CatalogSection
      id="card"
      title="Thẻ và khay"
      description="Thẻ nền surface bo lg; khay nền bg-subtle bo 2xl, đệm 8 px."
    >
      <div className="catalog-stack">
        <DemoRow label="Đệm none, md, lg">
          <Card padding="none">
            <p className="catalog-card-text">Không đệm</p>
          </Card>
          <Card padding="md">Đệm 20 px</Card>
          <Card padding="lg">Đệm 24 px</Card>
        </DemoRow>
        <DemoRow label="Thẻ trong khay">
          <CardTray>
            <Card padding="md">
              Tủ tài liệu <Badge tone="accent">Mới</Badge>
            </Card>
            <Card padding="md">Quỹ xóm</Card>
          </CardTray>
        </DemoRow>
      </div>
    </CatalogSection>
  );
}
