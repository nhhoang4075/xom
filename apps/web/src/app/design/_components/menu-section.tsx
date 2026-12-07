"use client";

import { Button, ContextMenu, Icon, Menu, type MenuItem } from "@xom/ui";
import { Copy, Ellipsis, LogOut, MessageCircle } from "lucide-react";
import { CatalogSection } from "./catalog-section.tsx";
import { DemoRow } from "./demo-row.tsx";

const noop = () => {};

const ITEMS: MenuItem[] = [
  { key: "leave", label: "Rời xóm", icon: LogOut, danger: true, onSelect: noop },
  { key: "copy", label: "Sao chép link", icon: Copy, shortcut: "⌘C", onSelect: noop },
  { key: "chat", label: "Nhắn tin", icon: MessageCircle, onSelect: noop },
  { key: "off", label: "Đi tới", disabled: true, onSelect: noop },
];

export function MenuSection() {
  return (
    <CatalogSection id="menu" title="Menu" description="Mục nguy hiểm luôn nằm cuối, sau đường chia.">
      <div className="catalog-stack">
        <DemoRow label="Menu thả xuống">
          <Menu trigger={<Button>Tuỳ chọn xóm</Button>} items={ITEMS} />
          <Menu
            trigger={
              <Button variant="icon" aria-label="Thêm">
                <Icon icon={Ellipsis} />
              </Button>
            }
            items={ITEMS}
          />
        </DemoRow>
        <DemoRow label="Chuột phải">
          <ContextMenu items={ITEMS}>
            <div className="catalog-tile">Bấm chuột phải vào đây</div>
          </ContextMenu>
        </DemoRow>
      </div>
    </CatalogSection>
  );
}
