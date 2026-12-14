import { CHAT_IMAGE_CONTENT_TYPES, type CreateChatImageRequest, MAX_FILE_BYTES } from "@xom/protocol";
import { api } from "#src/lib/api/endpoints.ts";

type Destination = { channel: "zone"; spaceId: string; zoneId: string } | { channel: "dm"; toUserId: string };

export function isPrivateChatImageFile(file: File) {
  return (
    (CHAT_IMAGE_CONTENT_TYPES as readonly string[]).includes(file.type) &&
    file.size > 0 &&
    file.size <= MAX_FILE_BYTES
  );
}

export async function uploadPrivateChatImage(file: File, destination: Destination): Promise<string> {
  const contentType = CHAT_IMAGE_CONTENT_TYPES.find((mime) => mime === file.type);
  if (!contentType || !isPrivateChatImageFile(file))
    throw new Error("Chọn PNG, JPEG, WebP hoặc GIF không quá 25 MB.");
  const body: CreateChatImageRequest = { ...destination, contentType, sizeBytes: file.size };
  const ticket = await api.createChatImage(body);
  const response = await fetch(ticket.uploadUrl, {
    method: "PUT",
    headers: ticket.uploadHeaders,
    body: file,
  });
  if (!response.ok) throw new Error("Không tải được ảnh. Hãy thử lại.");
  return (await api.completeChatImage(ticket.chatImageId)).chatImageId;
}
