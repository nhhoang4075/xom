"use client";

import { Button } from "@xom/ui";
import { SystemMessage } from "#src/components/system-message.tsx";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <SystemMessage title="Xóm đang gặp sự cố. Thử lại sau ít phút">
      <Button variant="primary" onClick={retry}>
        Thử lại
      </Button>
    </SystemMessage>
  );
}
