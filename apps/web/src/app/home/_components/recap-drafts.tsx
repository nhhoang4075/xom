"use client";

import { useQuery } from "@tanstack/react-query";
import { recapDuration } from "@xom/core/rules/recap";
import type { Me, RecapSource } from "@xom/protocol";
import { Button, Card } from "@xom/ui";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import page from "#src/components/page.module.css";
import { api } from "#src/lib/api/endpoints.ts";
import { RECAP_LABELS, RECAP_PARAM, readRecapParam, recapDraftsKey } from "#src/lib/recap.ts";
import { RecapDialog } from "./recap-dialog.tsx";
import styles from "./recap-drafts.module.css";

const MAX_DRAFTS = 3;

export function RecapDrafts({ me }: { me: Me }) {
  const router = useRouter();
  const linked = readRecapParam(useSearchParams().get(RECAP_PARAM));
  const [opened, setOpened] = useState<RecapSource | null>(null);
  const drafts = useQuery({
    queryKey: recapDraftsKey(me.userId),
    queryFn: () => api.myRecapDrafts(MAX_DRAFTS),
    retry: 1,
  });
  const items = drafts.data?.items ?? [];
  const source = opened ?? linked;

  function close() {
    setOpened(null);
    if (linked) router.replace("/home", { scroll: false });
  }

  return (
    <>
      {items.length > 0 ? (
        <Card padding="md" className={styles.drafts}>
          <span className={page.eyebrow}>Bản tóm tắt chờ bạn đăng</span>
          <ul className={styles.list}>
            {items.map((draft) => (
              <li key={`${draft.source.kind}:${draft.source.id}`} className={styles.draft}>
                <span className={styles.text}>
                  <strong className={styles.title}>{draft.title}</strong>
                  <span className={`${page.small} ${page.muted}`}>
                    {RECAP_LABELS[draft.source.kind]} ·{" "}
                    {recapDuration(Date.parse(draft.startedAt), Date.parse(draft.endedAt))}
                  </span>
                </span>
                <Button size="sm" onClick={() => setOpened(draft.source)}>
                  Xem và đăng
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {source ? <RecapDialog source={source} me={me} onClose={close} /> : null}
    </>
  );
}
