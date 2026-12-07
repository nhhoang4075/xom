"use client";

import { Button, Icon } from "@xom/ui";
import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { SystemMessage } from "#src/components/system-message.tsx";

export default function NotFoundPage() {
  const router = useRouter();

  return (
    <SystemMessage code="404" title="Không tìm thấy trang này">
      <Button variant="primary" onClick={() => router.push("/home")}>
        <Icon icon={ArrowLeft} />
        Về bảng tin
      </Button>
    </SystemMessage>
  );
}
