"use client";

import { Button, Icon, Tooltip } from "@xom/ui";
import { Mic } from "lucide-react";
import { CatalogSection } from "./catalog-section.tsx";
import { DemoRow } from "./demo-row.tsx";

export function TooltipSection() {
  return (
    <CatalogSection id="tooltip" title="Tooltip" description="Hiện sau 400 ms di chuột, hoặc ngay khi focus.">
      <DemoRow label="Có phím tắt">
        <Tooltip content="Bật mic" shortcut="M">
          <Button>Mic</Button>
        </Tooltip>
        <Button variant="icon" aria-label="Bật mic" shortcut="M">
          <Icon icon={Mic} />
        </Button>
      </DemoRow>
    </CatalogSection>
  );
}
