"use client";

import { Button, ConfirmDialog, Dialog, Field, Select } from "@xom/ui";
import { useState } from "react";
import { CatalogSection } from "./catalog-section.tsx";
import { DemoRow } from "./demo-row.tsx";

const ROWS = Array.from({ length: 24 }, (_, index) => `Dòng nội dung ${index + 1}`);

export function DialogSection() {
  const [confirming, setConfirming] = useState(false);

  return (
    <CatalogSection id="dialog" title="Hộp thoại" description="Esc đóng và focus trở về nút đã mở.">
      <DemoRow label="Thường, dài, xác nhận">
        <Dialog
          title="Đổi tên xóm"
          trigger={<Button>Đổi tên</Button>}
          actions={<Button variant="primary">Lưu</Button>}
        >
          <div className="catalog-stack">
            <Field label="Tên xóm" defaultValue="Nhóm CTDL" />
            <Select label="Ai được mời" options={[{ value: "admin", label: "Quản lý" }]} />
          </div>
        </Dialog>
        <Dialog
          title="Nội dung dài"
          size="wide"
          trigger={<Button>Mở hộp rộng</Button>}
          actions={<Button variant="primary">Lưu</Button>}
        >
          {ROWS.map((row) => (
            <p key={row}>{row}</p>
          ))}
        </Dialog>
        <ConfirmDialog
          title="Xoá tài liệu này?"
          description="Không hoàn tác được."
          confirmLabel="Xoá tài liệu"
          cancelLabel="Giữ lại"
          tone="danger"
          open={confirming}
          onOpenChange={setConfirming}
          onConfirm={() => setConfirming(false)}
          trigger={<Button>Xoá tài liệu</Button>}
        />
      </DemoRow>
    </CatalogSection>
  );
}
