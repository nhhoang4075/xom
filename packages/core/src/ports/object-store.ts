/** Metadata của một object trong store khi kiểm tra bằng `head()`. */
export interface ObjectMeta {
  contentType: string;
  sizeBytes: number;
}

/**
 * Port kho lưu trữ file nhị phân (ảnh đại diện, tệp đính kèm) qua Cloudflare R2 hoặc đĩa cục bộ (spec/06 §6).
 * Service sinh vé tải lên presigned URL cho client; sau khi client tải lên xong, service kiểm tra qua `head()`.
 */
export interface ObjectStore {
  /**
   * Sinh URL có chữ ký để client PUT file trực tiếp lên kho.
   * `ttlSeconds`: thời gian URL còn hiệu lực (ví dụ 300 giây cho ảnh đại diện).
   */
  presignPut(
    key: string,
    contentType: string,
    maxBytes: number,
    ttlSeconds: number,
  ): Promise<{ url: string; headers: Record<string, string> }>;

  /** Lấy thông tin kích thước và Content-Type của file; trả `null` nếu file không tồn tại. */
  head(key: string): Promise<ObjectMeta | null>;

  /** Xoá một object khỏi kho lưu trữ. Không ném lỗi nếu object không tồn tại. */
  delete(key: string): Promise<void>;
}
