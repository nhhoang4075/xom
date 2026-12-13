import { describe, expect, test } from "bun:test";
import { UploadStageError, uploadFailureMessage } from "#src/lib/files/upload-failure.ts";

describe("uploadFailureMessage", () => {
  test("names the storage step and the HTTP status", () => {
    expect(uploadFailureMessage("put", 401)).toBe("Không gửi được tệp lên kho lưu trữ (mã 401). Thử lại");
  });

  test("names the confirmation step", () => {
    expect(uploadFailureMessage("complete", 400)).toBe("Máy chủ chưa xác nhận được tệp (mã 400). Thử lại");
  });

  test("says there was no response when the request never got a status", () => {
    expect(uploadFailureMessage("put", 0)).toBe(
      "Không gửi được tệp lên kho lưu trữ (không có phản hồi). Thử lại",
    );
  });

  test("keeps the stage and status on the error", () => {
    const error = new UploadStageError("put", 403);
    expect(error.stage).toBe("put");
    expect(error.status).toBe(403);
  });
});
