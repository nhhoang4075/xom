"use client";

import { Button, ConfirmDialog, Dialog, Field } from "@xom/ui";
import { useEffect, useState } from "react";
import { FormError } from "#src/components/form-message.tsx";
import { api } from "#src/lib/api/endpoints.ts";

export function CalendarFeedDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);

  async function load(request: typeof api.getCalendarFeed, failure: string) {
    setLoading(true);
    setError(null);
    try {
      setUrl((await request()).url);
      setCopied(false);
    } catch {
      setError(failure);
    } finally {
      setLoading(false);
    }
  }

  const loadCurrent = () => load(api.getCalendarFeed, "Không tải được liên kết lịch.");

  // biome-ignore lint/correctness/useExhaustiveDependencies: load the link once each time the dialog opens
  useEffect(() => {
    if (open) void loadCurrent();
  }, [open]);

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setError("Không chép được. Hãy chọn liên kết rồi tự chép.");
    }
  }

  async function rotate() {
    await load(api.rotateCalendarFeed, "Không đổi được liên kết lịch.");
    setConfirming(false);
  }

  return (
    <>
      <Dialog
        title="Thêm vào lịch của bạn"
        description="Thêm liên kết này vào Google Calendar hoặc Apple Calendar để xem sự kiện của mọi xóm bạn tham gia. Ai có liên kết đều xem được, nên đừng chia sẻ."
        open={open}
        onOpenChange={onOpenChange}
        actions={
          url ? (
            <>
              <Button variant="secondary" onClick={() => setConfirming(true)}>
                Đổi liên kết
              </Button>
              <Button variant="primary" onClick={() => void copy(url)}>
                {copied ? "Đã chép" : "Chép liên kết"}
              </Button>
            </>
          ) : loading ? null : (
            <Button onClick={() => void loadCurrent()}>Thử lại</Button>
          )
        }
      >
        {url ? (
          <Field
            label="Liên kết lịch của bạn"
            readOnly
            value={url}
            onFocus={(event) => event.currentTarget.select()}
          />
        ) : loading ? (
          <p>Đang tải liên kết…</p>
        ) : null}
        {error ? <FormError>{error}</FormError> : null}
      </Dialog>
      <ConfirmDialog
        title="Đổi liên kết lịch?"
        description="Liên kết cũ ngừng hoạt động ngay. Bạn cần thêm lại liên kết mới vào ứng dụng lịch."
        confirmLabel="Đổi liên kết"
        cancelLabel="Giữ nguyên"
        open={confirming}
        onOpenChange={setConfirming}
        loading={loading}
        onConfirm={() => void rotate()}
      />
    </>
  );
}
