"use client";

import { useMutation } from "@tanstack/react-query";
import type { CreateReportRequest } from "@xom/protocol";
import { Button, Dialog, Select, TextareaField } from "@xom/ui";
import { useState } from "react";
import { FormError } from "#src/components/form-message.tsx";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { REPORT_REASON_LABELS, REPORT_TARGET_LABELS } from "#src/lib/report-labels.ts";
import { useToast } from "#src/providers/toast.tsx";
import styles from "./report-dialog.module.css";

type Reason = CreateReportRequest["reason"];

const reasons = (Object.keys(REPORT_REASON_LABELS) as Reason[]).map((value) => ({
  value,
  label: REPORT_REASON_LABELS[value],
}));

export function ReportDialog({
  targetKind,
  targetId,
  onClose,
  onReported,
}: Pick<CreateReportRequest, "targetKind" | "targetId"> & {
  onClose: () => void;
  onReported?: (() => void) | undefined;
}) {
  const { toast } = useToast();
  const [reason, setReason] = useState<Reason | "">("");
  const [note, setNote] = useState("");
  const send = useMutation({
    mutationFn: (body: CreateReportRequest) => api.createReport(body),
    onSuccess: () => {
      toast.success("Đã gửi báo cáo");
      onReported?.();
      onClose();
    },
  });

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !send.isPending) onClose();
      }}
      title={`Báo cáo ${REPORT_TARGET_LABELS[targetKind].toLocaleLowerCase("vi-VN")}`}
      description="Chọn lý do phù hợp nhất với nội dung này."
      actions={
        <>
          <Button disabled={send.isPending} onClick={onClose}>
            Huỷ
          </Button>
          <Button
            variant="primary"
            disabled={!reason}
            loading={send.isPending}
            onClick={() => {
              if (reason)
                send.mutate({ targetKind, targetId, reason, ...(note.trim() && { note: note.trim() }) });
            }}
          >
            {send.isPending ? "Đang gửi…" : "Gửi báo cáo"}
          </Button>
        </>
      }
    >
      <div className={styles.fields}>
        <Select
          label="Lý do"
          placeholder="Chọn lý do"
          options={reasons}
          value={reason}
          onValueChange={setReason}
          disabled={send.isPending}
        />
        <TextareaField
          label="Ghi chú (không bắt buộc)"
          maxLength={1000}
          value={note}
          disabled={send.isPending}
          onChange={(event) => setNote(event.target.value)}
        />
        {send.error ? (
          <FormError>
            {send.error instanceof ApiError ? send.error.message : "Không gửi được báo cáo. Hãy thử lại."}
          </FormError>
        ) : null}
      </div>
    </Dialog>
  );
}
