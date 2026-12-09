import type { LedgerEntry } from "@xom/protocol";

const LABELS: Record<LedgerEntry["reason"], string> = {
  focus: "Tập trung",
  gathering: "Tụ họp",
  thanks: "Lời cảm ơn",
  collab_contribution: "Cùng làm bảng trắng",
  file_shared: "Chia sẻ tài liệu",
  meetup_hosted: "Tổ chức buổi hẹn",
  meetup_on_time: "Đến đúng giờ buổi hẹn",
  streak: "Chuỗi ngày",
  quest: "Nhiệm vụ",
  fund_share: "Phần vào quỹ xóm",
  fund_contribution: "Góp vào quỹ xóm",
  purchase: "Mua đồ",
  refund: "Hoàn lại",
  adjustment: "Điều chỉnh",
};

export function ledgerReasonLabel(reason: LedgerEntry["reason"]): string {
  return LABELS[reason];
}
