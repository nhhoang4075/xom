import type { Report } from "@xom/protocol";

export const REPORT_REASON_LABELS: Record<Report["reason"], string> = {
  spam: "Spam",
  harassment: "Quấy rối",
  inappropriate: "Nội dung không phù hợp",
  copyright: "Vi phạm bản quyền",
  malware: "Mã độc",
  other: "Lý do khác",
};

export const REPORT_TARGET_LABELS: Record<Report["targetKind"], string> = {
  file: "Tài liệu",
  post: "Bài đăng",
  comment: "Bình luận",
  chat_message: "Tin nhắn",
  user: "Người dùng",
  guestbook_entry: "Lưu bút",
  space: "Xóm",
};
