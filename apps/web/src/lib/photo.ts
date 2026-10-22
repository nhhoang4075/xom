import { api } from "#src/lib/api/endpoints.ts";

/**
 * Trả về URL đọc ảnh đại diện công khai từ `photoKey` (spec/06 §6).
 * Đọc biến môi trường `PUBLIC_FILES_URL` (hoặc `NEXT_PUBLIC_FILES_URL`).
 * Không fallback về localhost ngoài dev/test.
 * Nếu `photoKey` null/undefined thì trả về `null`.
 */
export function photoUrl(photoKey: string | null | undefined): string | null {
  if (!photoKey) return null;
  const configured = process.env.PUBLIC_FILES_URL ?? process.env.NEXT_PUBLIC_FILES_URL;
  const baseUrl =
    configured ||
    (process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test"
      ? "http://localhost:3001/dev/objects"
      : "");
  if (!baseUrl) return null;
  return `${baseUrl.replace(/\/$/, "")}/${photoKey}`;
}

/**
 * Cắt ảnh vuông ở giữa và thu về kích thước 512×512 qua HTML5 Canvas, đồng thời loại bỏ toàn bộ EXIF.
 * Xuất WebP (chất lượng 0.85); nếu trình duyệt không hỗ trợ hoặc trả về PNG thì đổi sang JPEG.
 * Tuyệt đối không gửi PNG (spec/05 và spec/06).
 * Trả về `blob`, `contentType`, và `previewUrl` (URL.createObjectURL) để xem trước.
 */
export async function cropAndCompressAvatar(file: File | Blob): Promise<{
  blob: Blob;
  contentType: "image/webp" | "image/jpeg";
  previewUrl: string;
}> {
  const img = await loadImage(file);
  const size = Math.min(img.width, img.height);
  const startX = (img.width - size) / 2;
  const startY = (img.height - size) / 2;

  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Không thể khởi tạo canvas 2D");

  ctx.drawImage(img, startX, startY, size, size, 0, 0, 512, 512);

  // Thử xuất WebP trước
  const webpBlob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/webp", 0.85);
  });

  // Kiểm tra chặt chẽ: một số trình duyệt âm thầm xuất PNG khi xin WebP
  if (webpBlob && webpBlob.type === "image/webp") {
    return {
      blob: webpBlob,
      contentType: "image/webp",
      previewUrl: URL.createObjectURL(webpBlob),
    };
  }

  // Fallback sang JPEG
  const jpegBlob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/jpeg", 0.85);
  });

  if (jpegBlob && (jpegBlob.type === "image/jpeg" || jpegBlob.type === "image/jpg")) {
    return {
      blob: jpegBlob,
      contentType: "image/jpeg",
      previewUrl: URL.createObjectURL(jpegBlob),
    };
  }

  throw new Error("Trình duyệt không hỗ trợ xuất ảnh WebP hoặc JPEG");
}

function loadImage(file: File | Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Không thể nạp file ảnh"));
    };
    img.src = url;
  });
}

/**
 * Tải ảnh đại diện đã cắt và xem trước lên kho lưu trữ:
 * 1. Xin vé tải lên từ POST /me/photo-uploads.
 * 2. PUT nhị phân trực tiếp lên R2 / dev store.
 * Trả về `photoKey` sẵn sàng để PATCH /me.
 */
export async function uploadAvatar(blob: Blob, contentType: "image/webp" | "image/jpeg"): Promise<string> {
  const ticket = await api.createPhotoUpload({
    contentType,
    sizeBytes: blob.size,
  });

  const res = await fetch(ticket.uploadUrl, {
    method: "PUT",
    headers: ticket.uploadHeaders,
    body: blob,
  });

  if (!res.ok) {
    throw new Error(`Tải ảnh lên thất bại (${res.status})`);
  }

  return ticket.photoKey;
}
