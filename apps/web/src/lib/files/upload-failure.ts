export type UploadFailureStage = "put" | "complete";

export class UploadStageError extends Error {
  readonly stage: UploadFailureStage;
  readonly status: number;

  constructor(stage: UploadFailureStage, status: number) {
    super(`upload_${stage}_failed_${status}`);
    this.stage = stage;
    this.status = status;
  }
}

export function uploadFailureMessage(stage: UploadFailureStage, status: number): string {
  const code = status > 0 ? `mã ${status}` : "không có phản hồi";
  return stage === "put"
    ? `Không gửi được tệp lên kho lưu trữ (${code}). Thử lại`
    : `Máy chủ chưa xác nhận được tệp (${code}). Thử lại`;
}
