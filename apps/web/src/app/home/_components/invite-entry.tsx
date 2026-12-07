"use client";

import { Button, Dialog, Field, Icon } from "@xom/ui";
import { Link2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type SubmitEvent, useId, useState } from "react";
import { inviteCodeFrom } from "#src/lib/paths.ts";
import list from "./space-list.module.css";

export function InviteEntry() {
  const router = useRouter();
  const formId = useId();
  const [input, setInput] = useState("");
  const code = inviteCodeFrom(input);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (code) router.push(`/invite/${encodeURIComponent(code)}`);
  }

  return (
    <Dialog
      title="Tham gia xóm"
      trigger={
        <button type="button" className={`${list.item} ${list.action}`}>
          <Icon icon={Link2} size={16} />
          Tham gia xóm
        </button>
      }
      actions={
        <Button type="submit" form={formId} variant="primary" disabled={!code}>
          Tiếp tục
        </Button>
      }
    >
      <form id={formId} onSubmit={submit}>
        <Field
          label="Mã mời hoặc link lời mời"
          value={input}
          onChange={(event) => setInput(event.target.value)}
        />
      </form>
    </Dialog>
  );
}
