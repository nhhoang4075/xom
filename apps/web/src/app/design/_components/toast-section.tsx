"use client";

import { Button, Toast, type ToastKind } from "@xom/ui";
import { useState } from "react";
import { CatalogSection } from "./catalog-section.tsx";

type ToastExample = {
  id: string;
  kind: ToastKind;
  message: string;
  actionLabel?: string;
};

const EXAMPLES: ToastExample[] = [
  { id: "info", kind: "info", message: "Đã sao chép link mời." },
  { id: "success", kind: "success", message: "Đã lưu" },
  { id: "error", kind: "error", message: "Chưa lưu được. Đã trả lại như cũ.", actionLabel: "Thử lại" },
];

export function ToastSection() {
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const dismiss = (id: string) => setDismissed((current) => new Set(current).add(id));

  return (
    <CatalogSection
      id="toast"
      title="Toast"
      description="Toast lỗi dùng role alert, hai loại còn lại dùng role status. Nút đóng và nút hành động hoạt động thật."
    >
      <div className="catalog-stack">
        <div className="catalog-toast-stack">
          {EXAMPLES.filter(({ id }) => !dismissed.has(id)).map(({ id, kind, message, actionLabel }) => (
            <Toast
              key={id}
              kind={kind}
              message={message}
              action={actionLabel ? { label: actionLabel, onClick: () => dismiss(id) } : undefined}
              onDismiss={() => dismiss(id)}
            />
          ))}
        </div>
        <div>
          <Button variant="secondary" onClick={() => setDismissed(new Set())} disabled={dismissed.size === 0}>
            Hiện lại tất cả
          </Button>
        </div>
      </div>
    </CatalogSection>
  );
}
