import { apiPath } from "@xom/protocol";
import { API_URL, accessTokens } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";

/**
 * Returns the API read URL for `photoKey` (spec/06 §6).
 * Returns `null` when no photo key was supplied.
 */
export function photoUrl(photoKey: string | null | undefined): string | null {
  if (!photoKey) return null;
  return `${API_URL}${apiPath(`/photos/${photoKey}`)}`;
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

async function putPhoto(
  ticket: { uploadUrl: string; uploadHeaders: Record<string, string>; photoKey: string },
  blob: Blob,
): Promise<string> {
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

export async function uploadAvatar(blob: Blob, contentType: "image/webp" | "image/jpeg"): Promise<string> {
  return putPhoto(await api.createPhotoUpload({ contentType, sizeBytes: blob.size }), blob);
}

export async function uploadSpacePhoto(
  spaceId: string,
  blob: Blob,
  contentType: "image/webp" | "image/jpeg",
): Promise<string> {
  return putPhoto(await api.createSpacePhotoUpload(spaceId, { contentType, sizeBytes: blob.size }), blob);
}

export const POST_PHOTO_MAX_INPUT = 10 * 1024 * 1024;
const POST_PHOTO_MAX_UPLOAD = 2 * 1024 * 1024;
const POST_PHOTO_MAX_SIDE = 2048;

export async function compressPostPhoto(file: Blob): Promise<{
  blob: Blob;
  contentType: "image/webp" | "image/jpeg";
  previewUrl: string;
}> {
  if (file.size > POST_PHOTO_MAX_INPUT) throw new Error("Ảnh tối đa 10 MB.");
  const img = await loadImage(file);
  if (!img.width || !img.height) throw new Error("Ảnh không hợp lệ.");
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Không thể xử lý ảnh.");
  const scale = Math.min(1, POST_PHOTO_MAX_SIDE / Math.max(img.width, img.height));
  for (const multiplier of [1, 0.75, 0.5, 0.25]) {
    canvas.width = Math.max(1, Math.round(img.width * scale * multiplier));
    canvas.height = Math.max(1, Math.round(img.height * scale * multiplier));
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const contentType of ["image/webp", "image/jpeg"] as const) {
      for (const quality of [0.85, 0.65, 0.45]) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, contentType, quality),
        );
        if (blob?.type === contentType && blob.size > 0 && blob.size <= POST_PHOTO_MAX_UPLOAD) {
          return { blob, contentType, previewUrl: URL.createObjectURL(blob) };
        }
      }
    }
  }
  throw new Error("Không thể nén ảnh xuống 2 MB.");
}

export async function uploadPostPhoto(blob: Blob, contentType: "image/webp" | "image/jpeg"): Promise<string> {
  return putPhoto(await api.createPostPhotoUpload({ contentType, sizeBytes: blob.size }), blob);
}

export async function fetchPostPhoto(photoKey: string, signal?: AbortSignal): Promise<Blob> {
  const url = photoUrl(photoKey);
  if (!url) throw new Error("Missing photo key");
  const token = await accessTokens.ready();
  const get = (bearer: string | null) =>
    fetch(url, {
      credentials: "omit",
      cache: "no-store",
      ...(signal ? { signal } : {}),
      headers: bearer ? { Authorization: `Bearer ${bearer}` } : {},
    });
  let res = await get(token);
  if (
    res.status === 401 &&
    ((accessTokens.current && accessTokens.current !== token) || (await accessTokens.refresh()))
  ) {
    res = await get(accessTokens.current);
  }
  if (!res.ok) throw new Error("Không tải được ảnh.");
  const blob = await res.blob();
  if (blob.type !== "image/jpeg" && blob.type !== "image/webp") throw new Error("Ảnh không hợp lệ.");
  return blob;
}
