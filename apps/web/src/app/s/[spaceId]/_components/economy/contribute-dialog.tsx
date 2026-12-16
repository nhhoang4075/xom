"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Button, Dialog } from "@xom/ui";
import { type CSSProperties, type FormEvent, useEffect, useRef, useState } from "react";
import { XuCoin } from "#src/components/xu-coin.tsx";
import { useDelayedLoading } from "#src/hooks/use-delayed-loading.ts";
import { api } from "#src/lib/api/endpoints.ts";
import {
  contributionGauge,
  contributionPresets,
  GAUGE_SLOTS,
  parseContribution,
} from "#src/lib/economy/fund-display.ts";
import { walletQueryKeys } from "#src/lib/economy/wallet-cache.ts";
import { formatCoins } from "#src/lib/look/coins.ts";
import { useToast } from "#src/providers/toast.tsx";
import styles from "./contribute-dialog.module.css";

const DEFAULT_AMOUNT = 10;
const SLOT_KEYS = Array.from({ length: GAUGE_SLOTS }, (_, index) => `slot-${index + 1}`);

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
  const [wanted, setWanted] = useState(DEFAULT_AMOUNT);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const showLoading = useDelayedLoading(busy);
  const attempt = useRef<{ amount: number; key: string } | null>(null);
  const max = balance ?? 0;
  const amount = Math.min(Math.max(wanted, 1), Math.max(max, 1));
  const filled = contributionGauge(amount, max);
  const empty = max < 1;

  useEffect(() => {
    if (open) return;
    setWanted(DEFAULT_AMOUNT);
    setError(null);
    attempt.current = null;
  }, [open]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const parsed = parseContribution(String(amount), balance);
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
          <Button
            type="submit"
            form="contribute-form"
            loading={showLoading}
            aria-disabled={busy || empty}
            disabled={empty}
          >
            Góp Xu
          </Button>
        </>
      }
    >
      <form id="contribute-form" className={styles.picker} onSubmit={(event) => void submit(event)}>
        <output className={styles.readout} aria-live="polite">
          <XuCoin size={32} />
          {empty ? 0 : formatCoins(amount)} Xu
        </output>
        <div className={styles.gauge} aria-hidden="true">
          {SLOT_KEYS.map((key, index) => (
            <span
              key={key}
              className={styles.slot}
              data-empty={index >= filled || undefined}
              data-latest={index === filled - 1 || undefined}
            >
              <XuCoin size={24} />
            </span>
          ))}
        </div>
        <input
          type="range"
          className={styles.slider}
          aria-label="Số Xu muốn góp"
          min={1}
          max={Math.max(max, 1)}
          step={1}
          value={amount}
          disabled={empty || busy}
          style={{ "--at": `${max > 1 ? ((amount - 1) / (max - 1)) * 100 : 100}%` } as CSSProperties}
          onChange={(event) => {
            setWanted(Number(event.currentTarget.value));
            setError(null);
          }}
        />
        {empty ? null : (
          <div className={styles.presets}>
            {contributionPresets(max).map((preset) => (
              <Button
                key={preset}
                type="button"
                variant="secondary"
                size="sm"
                aria-pressed={preset === amount}
                disabled={busy}
                onClick={() => {
                  setWanted(preset);
                  setError(null);
                }}
              >
                {preset === max ? "Tất cả" : preset}
              </Button>
            ))}
          </div>
        )}
        <p className={styles.note}>
          {balance === null
            ? "Đang tải ví…"
            : empty
              ? "Ví của bạn chưa có Xu để góp."
              : `Ví còn ${formatCoins(max - amount)} Xu sau khi góp.`}
        </p>
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </Dialog>
  );
}
