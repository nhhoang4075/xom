"use client";

import { Button } from "@xom/ui";
import { SystemMessage } from "#src/components/system-message.tsx";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <SystemMessage code="500" title="Xóm đang gặp sự cố">
      <Button onClick={retry}>Thử lại</Button>
    </SystemMessage>
  );
}
