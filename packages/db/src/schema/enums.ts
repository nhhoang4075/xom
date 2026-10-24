/**
 * Postgres enum types built from the shared arrays in @xom/protocol/enums.
 * Never retype values here. Adding a value = add it to the array (glossary first),
 * then `bun run generate` emits `ALTER TYPE ... ADD VALUE`. Removing/renaming a value
 * is a multi-step migration (see spec/06-data.md §Migration).
 */
import {
  CHAT_CHANNELS,
  COLLAB_DOC_KINDS,
  COMMENT_TARGETS,
  CURRENCIES,
  DIRS,
  FILE_SOURCES,
  FOCUS_END_REASONS,
  FOLLOW_TARGETS,
  ITEM_FUNCTIONS,
  ITEM_KINDS,
  JOIN_POLICIES,
  JOIN_REQUEST_STATES,
  LEDGER_REASONS,
  LOOK_LAYERS,
  MEETUP_KINDS,
  MEETUP_VISIBILITIES,
  POST_AUDIENCES,
  POST_KINDS,
  QUEST_KINDS,
  QUEST_SCOPES,
  RECORDING_END_REASONS,
  RECORDING_STATUSES,
  REPORT_REASONS,
  REPORT_STATES,
  REPORT_TARGETS,
  RHYTHMS,
  ROLES,
  RSVP_ANSWERS,
  SPACE_VISIBILITIES,
  TREE_STATES,
  WALLET_OWNERS,
  ZONE_MODES,
  ZONE_PRIVACIES,
} from "@xom/protocol/enums";
import { pgEnum } from "drizzle-orm/pg-core";

/** Enum Postgres `dir` (hướng avatar): `down`, `left`, `right`, `up`. */
export const dirEnum = pgEnum("dir", DIRS);
/**
 * Enum `space_visibility` (chế độ hiển thị của xóm):
 * - `public`: hiện ở Khám phá
 * - `unlisted`: có link mới vào
 * - `private`: chỉ người được mời
 */
export const spaceVisibilityEnum = pgEnum("space_visibility", SPACE_VISIBILITIES);
export const joinPolicyEnum = pgEnum("join_policy", JOIN_POLICIES);
export const joinRequestStateEnum = pgEnum("join_request_state", JOIN_REQUEST_STATES);
/**
 * Enum `role` (vai trò thành viên): `owner` (chủ xóm), `admin` (quản lý), `member` (thành viên), `guest` (khách).
 */
export const roleEnum = pgEnum("role", ROLES);
/**
 * Enum `zone_privacy`: `open` (thành viên nào cũng vào được) hoặc `private` (chỉ người có trong `zone_access`).
 */
export const zonePrivacyEnum = pgEnum("zone_privacy", ZONE_PRIVACIES);
/**
 * Enum `zone_mode`: `talk` (cả phòng nghe nhau), `quiet` (chỉ chat, không mic), `stage` (chỉ người trên sân khấu nói).
 */
export const zoneModeEnum = pgEnum("zone_mode", ZONE_MODES);
/**
 * Enum `look_layer`: các lớp diện mạo của avatar (`body`, `outfit`, `hair`).
 */
export const lookLayerEnum = pgEnum("look_layer", LOOK_LAYERS);
/** Enum `item_kind`: `furniture` (đặt trong xóm) hoặc `wearable` (avatar mặc). */
export const itemKindEnum = pgEnum("item_kind", ITEM_KINDS);
/**
 * Enum `item_function`: công dụng của món `furniture` (`whiteboard`, `note_board`, `calendar`, `cabinet`, `shelf`, `radio`, `projector`, `fame_board`, `recorder`, `mascot`). Không có công dụng thì là đồ trang trí.
 */
export const itemFunctionEnum = pgEnum("item_function", ITEM_FUNCTIONS);
/** Enum `currency`: `coin` (tiền, tiêu được) hoặc `xp` (điểm kinh nghiệm, không tiêu được). */
export const currencyEnum = pgEnum("currency", CURRENCIES);
/** Enum `wallet_owner`: ví của `user` hoặc của `space` (quỹ xóm). */
export const walletOwnerEnum = pgEnum("wallet_owner", WALLET_OWNERS);
/**
 * Enum `ledger_reason`: lý do một dòng sổ tồn tại. Gồm các lý do thưởng (`focus`, `gathering`, `thanks`, `collab_contribution`, `file_shared`, `meetup_hosted`, `meetup_on_time`, `streak`, `quest`) và lý do không phải thưởng (`fund_share`, `fund_contribution`, `purchase`, `refund`, `adjustment`).
 */
export const ledgerReasonEnum = pgEnum("ledger_reason", LEDGER_REASONS);
/** Enum `rhythm` (nhịp tập trung): `free` (tự do), `25_5`, `50_10`. */
export const rhythmEnum = pgEnum("rhythm", RHYTHMS);
/**
 * Enum `focus_end_reason` (vì sao phiên tập trung kết thúc): `stopped` (người dùng dừng), `check_missed` (bỏ lỡ hỏi thăm), `disconnected` (mất kết nối), `replaced` (bị phiên mới thay).
 */
export const focusEndReasonEnum = pgEnum("focus_end_reason", FOCUS_END_REASONS);
/** Enum `meetup_kind` (loại sự kiện): `meeting` (họp), `work` (làm việc), `fun` (giải trí), `other`. */
export const meetupKindEnum = pgEnum("meetup_kind", MEETUP_KINDS);
/** Enum `meetup_visibility`: `members` (mọi thành viên thấy) hoặc `invited` (chỉ người được mời). */
export const meetupVisibilityEnum = pgEnum("meetup_visibility", MEETUP_VISIBILITIES);
/** Enum `rsvp_answer`: `yes` (tham gia), `maybe` (có thể), `no` (không). */
export const rsvpAnswerEnum = pgEnum("rsvp_answer", RSVP_ANSWERS);
/** Enum `quest_scope`: nhiệm vụ của `user` (cá nhân) hoặc của cả xóm (`space`). */
export const questScopeEnum = pgEnum("quest_scope", QUEST_SCOPES);
/** Enum `quest_kind`: `weekly`, `build` (công trình của xóm, mở một khu). */
export const questKindEnum = pgEnum("quest_kind", QUEST_KINDS);
/** Enum `tree_state` (trạng thái cây trong vườn): `growing`, `grown`, `wilted`. */
export const treeStateEnum = pgEnum("tree_state", TREE_STATES);
/** Enum `collab_doc_kind`: `board` (bảng trắng) hoặc `note` (ghi chú). */
export const collabDocKindEnum = pgEnum("collab_doc_kind", COLLAB_DOC_KINDS);
/** Enum `file_source` (tệp đến từ đâu): `upload` (tải lên tủ/kệ) hoặc `chat`. */
export const fileSourceEnum = pgEnum("file_source", FILE_SOURCES);
/** Enum `chat_channel`: `space` (cả xóm), `zone` (phòng), `dm` (tin riêng). */
export const chatChannelEnum = pgEnum("chat_channel", CHAT_CHANNELS);
/** Enum `post_kind`: `text` hoặc `recap` (tóm tắt tự sinh). */
export const postKindEnum = pgEnum("post_kind", POST_KINDS);
/**
 * Enum `post_audience` (ai đọc được bài): `members` (thành viên xóm), `public`, `followers`, `friends`.
 */
export const postAudienceEnum = pgEnum("post_audience", POST_AUDIENCES);
/** Enum `follow_target`: theo dõi một `user` hoặc một `space`. */
export const followTargetEnum = pgEnum("follow_target", FOLLOW_TARGETS);
/** Enum `comment_target`: bình luận dưới `post`, `meetup` hoặc `file`. */
export const commentTargetEnum = pgEnum("comment_target", COMMENT_TARGETS);
/**
 * Enum `report_target`: thứ bị báo cáo (`file`, `post`, `comment`, `chat_message`, `user`, `guestbook_entry`, `space`).
 */
export const reportTargetEnum = pgEnum("report_target", REPORT_TARGETS);
/** Enum `report_reason`: `spam`, `harassment`, `inappropriate`, `copyright`, `malware`, `other`. */
export const reportReasonEnum = pgEnum("report_reason", REPORT_REASONS);
/** Enum `report_state`: `open`, `resolved`, `dismissed`. */
export const reportStateEnum = pgEnum("report_state", REPORT_STATES);
export const recordingStatusEnum = pgEnum("recording_status", RECORDING_STATUSES);
export const recordingEndReasonEnum = pgEnum("recording_end_reason", RECORDING_END_REASONS);
