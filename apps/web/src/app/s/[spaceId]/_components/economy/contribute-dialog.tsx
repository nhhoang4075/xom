"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Button, Dialog, Field } from "@xom/ui";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useDelayedLoading } from "#src/hooks/use-delayed-loading.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { parseContribution } from "#src/lib/economy/fund-display.ts";
import { walletQueryKeys } from "#src/lib/economy/wallet-cache.ts";
import { formatCoins } from "#src/lib/look/coins.ts";
import { useToast } from "#src/providers/toast.tsx";

export function ContributeDialog({
  spaceId,
  balance,
  open,
  onOpenChange,
}: {
  spaceId: string;
  balance: number | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const showLoading = useDelayedLoading(busy);
  const attempt = useRef<{ amount: number; key: string } | null>(null);

  useEffect(() => {
    if (open) return;
    setText("");
    setError(null);
    attempt.current = null;
  }, [open]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const parsed = parseContribution(text, balance);
    if (!parsed.ok) return setError(parsed.message);
    if (attempt.current?.amount !== parsed.amount) {
      attempt.current = { amount: parsed.amount, key: crypto.randomUUID() };
    }
    setBusy(true);
    setError(null);
    try {
      await api.contributeToFund(spaceId, { amount: parsed.amount }, attempt.current.key);
      toast.success(`Đã góp ${formatCoins(parsed.amount)} Xu vào quỹ xóm.`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: walletQueryKeys.mine }),
        queryClient.invalidateQueries({ queryKey: walletQueryKeys.fund(spaceId) }),
        queryClient.invalidateQueries({ queryKey: walletQueryKeys.fundLedger(spaceId) }),
        queryClient.invalidateQueries({ queryKey: walletQueryKeys.myLedger }),
      ]);
      onOpenChange(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Chưa góp được. Hãy thử lại.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      title="Góp vào quỹ xóm"
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
      actions={
        <>
          <Button variant="secondary" aria-disabled={busy} onClick={() => !busy && onOpenChange(false)}>
            Huỷ
          </Button>
          <Button type="submit" form="contribute-form" loading={showLoading} aria-disabled={busy}>
            Góp Xu
          </Button>
        </>
      }
    >
      <form id="contribute-form" onSubmit={(event) => void submit(event)}>
        <Field
          label="Số Xu"
          inputMode="numeric"
          autoComplete="off"
          value={text}
          hint={
            balance === null ? "Tối thiểu 1 Xu." : `Tối thiểu 1 Xu. Ví của bạn có ${formatCoins(balance)} Xu.`
          }
          error={error ?? undefined}
          onChange={(event) => {
            setText(event.target.value);
            setError(null);
          }}
        />
      </form>
    </Dialog>
  );
}
