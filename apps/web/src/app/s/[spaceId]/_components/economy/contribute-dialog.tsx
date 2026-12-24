"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Button, Dialog, Field } from "@xom/ui";
import { type FormEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { XuCoin } from "#src/components/xu-coin.tsx";
import { useDelayedLoading } from "#src/hooks/use-delayed-loading.ts";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import {
  type ContributionAttempt,
  contributionPresets,
  contributionSubmission,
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
  const attempt = useRef<ContributionAttempt | null>(null);
  const [pending, setPending] = useState<ContributionAttempt | null>(null);
  const [picker, setPicker] = useState<HTMLFormElement | null>(null);
  const [wheels, setWheels] = useState<HTMLDivElement | null>(null);
  const max = balance ?? 0;
  const parsedWanted = parseContribution(wanted, balance);
  const amount = pending?.amount ?? (parsedWanted.ok ? parsedWanted.amount : null);
  const places = Array.from({ length: digitCount(max) }, (_, index) => digitCount(max) - 1 - index);
  const empty = max < 1;
  const showWheel = wheelFits === true && parsedWanted.ok && pending === null;

  useEffect(() => {
    if (open || pending) return;
    setWanted(String(Math.min(DEFAULT_AMOUNT, Math.max(balance ?? DEFAULT_AMOUNT, 1))));
    setError(null);
    attempt.current = null;
  }, [open, pending, balance]);

  useLayoutEffect(() => {
    if (!picker || !wheels) return;

    const measure = () => {
      const nextFits = digitWheelFits(picker.clientWidth, wheels.offsetWidth);
      setWheelFits(nextFits);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(picker);
    observer.observe(wheels);
    return () => observer.disconnect();
  }, [picker, wheels]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const previous = attempt.current;
    const submission = contributionSubmission(previous, wanted, balance, () => crypto.randomUUID());
    if (!submission.ok) return setError(submission.message);
    const current = submission.attempt;
    attempt.current = current;
    setPending(current);
    setBusy(true);
    setError(null);
    try {
      await api.contributeToFund(spaceId, { amount: current.amount }, current.key);
      toast.success(`Đã góp ${formatCoins(current.amount)} Xu vào quỹ xóm.`);
      attempt.current = null;
      setPending(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: walletQueryKeys.mine }),
        queryClient.invalidateQueries({ queryKey: walletQueryKeys.fund(spaceId) }),
        queryClient.invalidateQueries({ queryKey: walletQueryKeys.fundLedger(spaceId) }),
        queryClient.invalidateQueries({ queryKey: walletQueryKeys.myLedger }),
      ]);
      onOpenChange(false);
    } catch (reason) {
      if (
        !previous &&
        reason instanceof ApiError &&
        reason.status >= 400 &&
        reason.status < 500 &&
        reason.status !== 408
      ) {
        attempt.current = null;
        setPending(null);
      }
      setError(
        reason instanceof Error ? reason.message : "Chưa xác nhận được kết quả. Hãy thử lại cùng khoản góp.",
      );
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
          {amount === null ? "—" : formatCoins(amount)} Xu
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
              digit={digitAt(amount ?? 1, place)}
              label={`Chữ số hàng ${10 ** place}`}
              disabled={empty || busy || !showWheel || pending !== null}
              onStep={(step) => {
                setWanted(String(stepDigit(amount ?? 1, place, step, max)));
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
            value={pending ? String(pending.amount) : wanted}
            disabled={busy || pending !== null}
            onChange={(event) => {
              setWanted(event.currentTarget.value);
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
                disabled={busy || pending !== null}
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
          {pending
            ? "Thử lại đúng khoản góp này để xác nhận kết quả, không tạo khoản góp mới."
            : balance === null
              ? "Đang tải ví…"
              : empty
                ? "Ví của bạn chưa có Xu để góp."
                : amount === null
                  ? "Nhập số Xu hợp lệ trong số dư ví."
                  : `Ví còn ${formatCoins(max - amount)} Xu sau khi góp.`}
        </p>
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
        <div className={styles.submit}>
          <Button
            type="submit"
            loading={showLoading}
            aria-disabled={busy || (empty && !pending)}
            disabled={busy || (empty && !pending)}
          >
            {pending ? "Thử lại" : "Góp Xu"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
