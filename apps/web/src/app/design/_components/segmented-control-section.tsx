import { SegmentedControl } from "@xom/ui";
import { CatalogSection } from "./catalog-section.tsx";
import { DemoRow } from "./demo-row.tsx";

const RHYTHMS = [
  { value: "free", label: "Tự do" },
  { value: "short", label: "25/5" },
  { value: "long", label: "50/10" },
] as const;

const CHANNELS = [
  { value: "zone", label: "Phòng", disabled: true },
  { value: "space", label: "Cả xóm" },
  { value: "direct", label: "Tin riêng" },
] as const;

export function SegmentedControlSection() {
  return (
    <CatalogSection id="segmented" title="Điều khiển phân đoạn" description="Từ 2 đến 4 lựa chọn.">
      <div className="catalog-stack">
        <DemoRow label="Mặc định">
          <SegmentedControl label="Nhịp" options={RHYTHMS} defaultValue="free" />
        </DemoRow>
        <DemoRow label="Một mục bị tắt">
          <SegmentedControl label="Kênh chat" options={CHANNELS} defaultValue="space" />
        </DemoRow>
        <DemoRow label="Tắt và đang tải">
          <SegmentedControl label="Nhịp đã tắt" options={RHYTHMS} defaultValue="short" disabled />
          <SegmentedControl label="Nhịp đang lưu" options={RHYTHMS} defaultValue="long" loading />
        </DemoRow>
      </div>
    </CatalogSection>
  );
}
