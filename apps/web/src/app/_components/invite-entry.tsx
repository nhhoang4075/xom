"use client";

import { Button, Card, CardTray, Field } from "@xom/ui";
import { useRouter } from "next/navigation";
import { type SubmitEvent, useState } from "react";
import { inviteCodeFrom } from "#src/lib/paths.ts";
import styles from "./invite-entry.module.css";

export function InviteEntry() {
  const router = useRouter();
  const [input, setInput] = useState("");
  const code = inviteCodeFrom(input);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (code) router.push(`/invite/${encodeURIComponent(code)}`);
  }

  return (
    <CardTray>
      <Card>
        <form className={styles.form} onSubmit={submit}>
          <Field
            className={styles.field}
            label="Mã mời hoặc link lời mời"
            value={input}
            onChange={(event) => setInput(event.target.value)}
          />
          <Button type="submit" disabled={!code}>
            Tiếp tục
          </Button>
        </form>
      </Card>
    </CardTray>
  );
}
