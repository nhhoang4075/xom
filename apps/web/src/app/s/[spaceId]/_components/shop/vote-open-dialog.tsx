"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type Item, VOTE_REASON_MAX } from "@xom/protocol";
import { Button, Dialog, TextareaField } from "@xom/ui";
import { type FormEvent, useEffect, useId, useState } from "react";
import { XuCoin } from "#src/components/xu-coin.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { failureText } from "#src/lib/economy/vote-display.ts";
import { walletQueryKeys } from "#src/lib/economy/wallet-cache.ts";
import { formatCoins } from "#src/lib/look/coins.ts";
import { useToast } from "#src/providers/toast.tsx";
import styles from "./vote-open-dialog.module.css";

export function VoteOpenDialog({
  spaceId,
  item,
  onClose,
  onOpened,
}: {
  spaceId: string;
  item: Item | null;
  onClose: () => void;
  onOpened: () => void;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [reason, setReason] = useState("");
  const form = useId();

  useEffect(() => {
    if (item) setReason("");
  }, [item]);

  const open = useMutation({
    mutationFn: (itemKey: string) =>
      api.buyForSpace(spaceId, { itemKey, reason: reason.trim() }, crypto.randomUUID()),
    onSuccess: () => {
      toast.success("Đã mở bình chọn");
      onClose();
      onOpened();
    },
    onError: (error) => toast.error(failureText(error, "Không mở được bình chọn")),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: walletQueryKeys.votes(spaceId) }),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (item && reason.trim()) open.mutate(item.itemKey);
  }

  return (
    <Dialog
      title={item ? `Mở bình chọn mua ${item.name}` : ""}
      open={item !== null}
      onOpenChange={(next) => {
        if (!next && !open.isPending) onClose();
      }}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          <Button
            type="submit"
            form={form}
            variant="accent"
            loading={open.isPending}
            disabled={!reason.trim()}
          >
            Mở bình chọn
          </Button>
        </>
      }
    >
      <form id={form} className={styles.form} onSubmit={submit}>
        {item ? (
          <span className={styles.price}>
            <XuCoin size={16} />
            {formatCoins(item.price)} Xu từ quỹ
          </span>
        ) : null}
        <TextareaField
          label="Lý do muốn mua"
          value={reason}
          maxLength={VOTE_REASON_MAX}
          onChange={(event) => setReason(event.target.value)}
        />
      </form>
    </Dialog>
  );
}
