"use client";

import { Button } from "@xom/ui";
import { useRouter } from "next/navigation";
import { SystemMessage } from "#src/components/system-message.tsx";

export default function NotFoundPage() {
  const router = useRouter();

  return (
    <SystemMessage title="Không tìm thấy trang này">
      <Button variant="primary" onClick={() => router.push("/")}>
        Về trang chủ
      </Button>
    </SystemMessage>
  );
}
