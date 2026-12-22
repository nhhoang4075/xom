"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Button, Dialog, Field } from "@xom/ui";
import { type FormEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { XuCoin } from "#src/components/xu-coin.tsx";
import { useDelayedLoading } from "#src/hooks/use-delayed-loading.ts";
import { api } from "#src/lib/api/endpoints.ts";
import {
  contributionPresets,
  digitAt,
  digitCount,
  digitWheelFits,
  parseContribution,
  stepDigit,
} from "#src/lib/economy/fund-display.ts";
import { walletQueryKeys } from "#src/lib/economy/wallet-cache.ts";
import { formatCoins } from "#src/lib/look/coins.ts";
import { useToast } from "#src/providers/toast.tsx";
import styles from "./contribute-dialog.module.css";
import { DigitWheel } from "./digit-wheel.tsx";

const DEFAULT_AMOUNT = 10;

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
  const [wanted, setWanted] = useState(String(DEFAULT_AMOUNT));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wheelFits, setWheelFits] = useState<boolean | null>(null);
  const showLoading = useDelayedLoading(busy);
  const attempt = useRef<{ amount: number; key: string } | null>(null);
  const [picker, setPicker] = useState<HTMLFormElement | null>(null);
  const [wheels, setWheels] = useState<HTMLDivElement | null>(null);
  const max = balance ?? 0;
  const numericWanted = Number(wanted);
  const amount = Math.min(
    Math.max(Number.isSafeInteger(numericWanted) ? numericWanted : 1, 1),
    Math.max(max, 1),
  );
  const places = Array.from({ length: digitCount(max) }, (_, index) => digitCount(max) - 1 - index);
  const empty = max < 1;
  const showWheel = wheelFits === true;

  useEffect(() => {
    if (open) return;
    setWanted(String(DEFAULT_AMOUNT));
    setError(null);
    attempt.current = null;
  }, [open]);

  useLayoutEffect(() => {
    if (!picker || !wheels) return;

    const measure = () => {
      const nextFits = digitWheelFits(picker.clientWidth, wheels.offsetWidth);
      setWheelFits(nextFits);
      if (!nextFits) {
        setWanted((current) => {
          if (!/^\d+$/.test(current)) return current;
          const parsed = Number(current);
          if (!Number.isSafeInteger(parsed) || parsed < 1) return current;
          return String(Math.min(parsed, Math.max(max, 1)));
        });
      }
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(picker);
    observer.observe(wheels);
    return () => observer.disconnect();
  }, [max, picker, wheels]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const parsed = parseContribution(showWheel ? String(amount) : wanted, balance);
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
      title="Đóng góp"
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
    >
      <form
        id="contribute-form"
        className={styles.picker}
        ref={setPicker}
        onSubmit={(event) => void submit(event)}
      >
        <output className={styles.readout} aria-live="polite">
          <XuCoin size={32} />
          {empty ? 0 : formatCoins(amount)} Xu
        </output>
        <div
          className={styles.wheels}
          ref={setWheels}
          data-hidden={!showWheel ? "" : undefined}
          aria-hidden={!showWheel}
          inert={!showWheel}
        >
          {places.map((place) => (
            <DigitWheel
              key={`place-${place}`}
              digit={digitAt(amount, place)}
              label={`Chữ số hàng ${10 ** place}`}
              disabled={empty || busy || !showWheel}
              onStep={(step) => {
                setWanted(String(stepDigit(amount, place, step, max)));
                setError(null);
              }}
            />
          ))}
        </div>
        {!showWheel ? (
          <Field
            label="Số Xu muốn góp"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            value={empty ? "" : wanted}
            disabled={empty || busy}
            onChange={(event) => {
              const digits = event.currentTarget.value.replace(/[^0-9]/g, "");
              if (digits) {
                const next = Number(digits);
                setWanted(!Number.isSafeInteger(next) || next > max ? String(Math.max(max, 1)) : digits);
              } else {
                setWanted("");
              }
              setError(null);
            }}
          />
        ) : null}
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
                  setWanted(String(preset));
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
        <div className={styles.submit}>
          <Button type="submit" loading={showLoading} aria-disabled={busy || empty} disabled={empty}>
            Góp Xu
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
